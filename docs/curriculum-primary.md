# Uganda Primary P4–P7: Maple's competency-based adaptation

Status: started 2026-12-06. Edwin supplied NCDC's subject-based primary curriculum for P4 to P7 (nine books,
2009–2012) and asked for it to be "improved to the standard of the lower secondary competency based curriculum" and
integrated into P4–P7. Edwin chose how it is labelled: **Maple's CBC adaptation of the NCDC primary curriculum**,
never shown as an official NCDC competency-based curriculum. This note is the programme: what the books hold, how the
adaptation is written, how it is stored, and the order it is built in. It follows every rule of
[curriculum-cbc.md](curriculum-cbc.md) §1 unless this note says otherwise.

## 1. Rules for the adaptation

- **Labelled as Maple's, everywhere.** The version is *Uganda Primary (P4–P7) — Maple Competency-Based Adaptation*.
  Every page that shows it says it is adapted by Maple from NCDC's primary curriculum and is not an official NCDC
  competency-based curriculum. Its basis is stored (`maple_adaptation`), so nothing can show it as official.
- **Nothing examinable is dropped.** UNEB's Primary Leaving Examination still examines the NCDC curriculum in these
  books. Every topic, subtopic and content item a book lists for a class stays in that class, in its term, with its
  periods. The adaptation reorganises and adds; it never removes or moves content between classes.
- **Maple's own words, with pages.** The books are NCDC copyright ("no part … should be reproduced"). Maple stores
  the structure (terms, topic and subtopic names, periods) and its own wording, each with the book and printed
  page it comes from. No paragraph of a book is copied.
- **The Lower Secondary standard, applied.** Each topic is written the way the Lower Secondary syllabuses write a
  topic (§3): a competency, learning outcomes tagged by kind, learner-centred activities, a sample assessment
  strategy, and the generic skills, values and cross-cutting issues it develops. Values are never assessed.
- **One curriculum, one catalogue.** The adaptation lives in the same `curriculum_*` tables as Lower Secondary,
  extended in place (§4). Everything already built on topics and outcomes (the topic workspace, activities,
  exercises, schemes of work, coverage, the content queue, progress) works for P4–P7 without a second copy.
- **Non-destructive and re-runnable.** Importing a class and subject again updates what changed and adds what is
  new. A topic no longer in a file is reported, never deleted. Existing ids, set-ups and records keep working.

## 2. Sources

All read against the PDFs Edwin supplied, 2026-12-06. Pages are the books' printed page numbers.

| Code | Book | Year | ISBN | Holds |
|---|---|---|---|---|
| `ncdc-p4-english-2010` | Primary Four English Syllabus | 2010 | 978-9970-117-43-7 | P4 English |
| `ncdc-p4-maths-2010` | Primary Four Mathematics Syllabus (read with OCR, no text layer; added 2026-12-07) | 2010 | 978-9970-117-40-6 | P4 Mathematics |
| `ncdc-p4-science-2009` | Primary Four Integrated Science Syllabus | 2009 | 978-9970-117-46-8 | P4 Integrated Science |
| `ncdc-p4-sst-2010` | Primary Four Social Studies Syllabus | 2010 | 978-9970-117-49-9 | P4 Social Studies |
| `ncdc-p5-set-one-2010` | Primary 5 Curriculum, Set One | 2010 | 978-9970-117-91-8 | P5 English, Integrated Science, Local Language, Mathematics, Religious Education, Social Studies |
| `ncdc-p5-set-two-2009` | Primary 5 Curriculum, Set Two | 2009 | (as printed) | P5 Creative Arts and Physical Education |
| `ncdc-p6-set-one-2010` | Primary Six Curriculum, Set One | 2010 | 978-9970-117-93-2 | P6 Set One subjects |
| `ncdc-p6-set-two-2010` | Primary Six Curriculum, Set Two | 2010 | 978-9970-117-94-9 | P6 CAPE 1–3 |
| `ncdc-p7-set-one-2012` | Primary Seven Curriculum, Set One | 2012 | 978-9970-117-95-6 | P7 Set One subjects |
| `ncdc-p7-set-two-2012` | Primary Seven Curriculum, Set Two | 2012 | 978-9970-117-96-3 | P7 CAPE 1–3 |
| `ncdc-lsc-framework-2019` | Lower Secondary Curriculum: Curriculum Framework (already held) | 2019 | 978-9970-00-130-9 | The generic skills, values, cross-cutting issues and Key Learning Outcomes the adaptation applies |

Held and not a source: the **P4 Kiswahili Syllabus Training Manual** (NCDC 2022), which is
guidance for teaching Kiswahili rather than a subject Maple offers at P4. Not supplied, so not adapted until held:
**P4 Religious Education, Local Language and Creative Arts and Physical Education**. P1–P3 follow the thematic
curriculum and are out of scope.

### Review register

| # | Where | The question | Maple's handling until decided |
|---|---|---|---|
| PR1 | Set One, Religious Education | The books give Christian and Islamic Religious Education as two parts of one subject; Maple offers one *Religious Education* at P4–P7. | One subject; each topic names its part (CRE or IRE). A learner's part is not chosen yet: both are shown, labelled. |
| PR2 | Set One, Local Language | The book gives a framework for any local language, not one language's content. | Adapted as a language-neutral framework; examples stay generic. |
| PR3 | Set Two | CAPE is three syllabuses (Music, Dance and Drama; Physical Education; Art and Technology); Maple offers one subject. | One subject with three strands; each topic names its strand. P7 Physical Education offers Mini-Cricket or Swimming as a choice (book p. 88), and P6 Cricket or Swimming (p. 141): both are kept, marked as alternatives. P6 Music, Dance and Drama repeats the same ten short topics every term; Maple groups each term's ten into three topics and keeps the book's topics as subtopics, with the book's periods. |
| PR4 | Every book | The books list life skills (for example self-awareness, empathy) that the Lower Secondary framework does not name. | Mapped to the nearest framework generic skill, value or cross-cutting issue (§3). |
| PR5 | PLE | UNEB has not published a competency-based PLE. | No exam format changes. Past papers stay labelled as they are. |
| PR6 | Set One, P6 Mathematics and Local Language | The books print 4 to 8 periods a topic (60 and 58 periods a year), far fewer than a primary timetable gives these subjects. | The book's periods are kept as printed; a school's scheme of work sets its own. |
| PR7 | Set One and Set Two, P5 | Science, Social Studies and Religious Education print no periods, Mathematics gives six lessons a week without a topic split, CAPE's Art and Technology gives its modules no terms and its taxes theme no periods. | Mathematics takes 72 periods a term spread by content; Science, Social Studies and Religious Education take the P6 book's term totals for the same subject (Science 60 a term, Social Studies 50, 55 and 55, CRE about 30 and IRE about 30), spread across the term's topics; Maple places Art and Technology's home skills in Term 1, crafts in Term 2 and enterprise in Term 3, and gives taxes 6 periods. English, Local Language, Music, Dance and Drama and Physical Education keep the book's periods. A school's scheme of work may change any of them. |
| PR8 | P4 English and Integrated Science | P4 English prints periods only for Topic 1 (22) and sub-topics 4.A, 6.A and 6.B; the P4 Science book's text could not be extracted, only its printed pages read. | English fills each term to 70 periods, the total the P4 Science outline gives a subject taught seven periods a week, keeping every period the book prints. Science was adapted from its printed pages (outline pp. xiii–xvi, 70 periods a term), checked topic by topic. Social Studies prints all its periods and keeps them. A school's scheme of work may change any of them. |
| PR9 | P4 Mathematics | The topic list (p. 4) puts perimeter and area in Length, Mass and Capacity, while the scope and sequence (p. 12) also lists them under 2-Dimensional Geometry; the topic list divides four-digit numbers without remainders (p. 2), the scope and sequence with and without (p. 8). | Perimeter and area are taught once, in Length, Mass and Capacity, and 2-Dimensional Geometry keeps the figures they are measured on; division covers remainders. The book's proposed periods are kept. |

## 3. How a topic is written

What a book gives for a topic, and what the adaptation stores in its place:

| The book | The adaptation (Lower Secondary standard) |
|---|---|
| Term, topic, subtopics, periods | Kept as they are, with the page |
| One *Learning Outcome* sentence | The topic's **competency**: one sentence on what the learner can do with it, in context |
| *Competences* (subject and language) and *Content* | **Learning outcomes**, lettered, each completing "The learner should be able to …" and tagged by kind: *k* knowledge, *u* understanding, *s* skills, *v* values and attitudes, *gs* generic skills. Every content item is covered by an outcome |
| *Activities* and *Guidance to the Teacher* | **Suggested learning activities**: learner-centred, done by the learner, with local materials |
| *Suggested Competences for Assessment* | **Sample assessment strategy**: what to observe, what to talk about with the learner and what product to look at, never a mark scheme |
| *Life Skills and Values* | The **generic skills**, **values** and **cross-cutting issues** the topic develops, from the framework's lists |

### Assessment: the Lower Secondary model at primary level

The adaptation assesses what Lower Secondary assesses, at the level of the primary class (curriculum-cbc.md §9),
so the same workflows apply: a learner attempts, a teacher assesses, and the evidence feeds their progress (phase
7c).

- **Formative assessment in every topic**: the sample assessment strategy reads the learner's work by observation,
  conversation and product. Values and attitudes are developed, never scored (outcomes tagged *v* are not put in a
  rubric on their own).
- **An Activity of Integration for every topic**: a real situation from a Ugandan learner's life (a school garden, a
  market, a bus trip), what the learner has to hand in, the outcomes it assesses, the generic skills and
  cross-cutting issues it builds, and a rubric. Each criterion assesses one of the topic's outcomes at Maple's three
  formative levels (*Further practice recommended*, *Developing*, *Demonstrating competency*), and every outcome the
  activity names is covered by a criterion. It is imported as a published Maple activity, code `<topic>-aoi`.
- **Project Work for every subject**: at least one individual project a term or more long across several topics,
  with its type (research, community, entrepreneurship, technology and design …), problem, milestones and their
  evidence, safety, reflection and a rubric on the same three levels. It is imported as a published Maple project.
- **Checked before writing**: every activity and project passes the same rules a teacher's does (the activities
  package's own check), so nothing the import writes could not have been written by hand.
- **Kept once started**: re-importing rewrites a Maple activity or project only while no learner has started it and
  no admin has archived it.
- **Verified, not illustrative**: an activity whose outcomes all come from an imported topic reads *Maple CBC
  activity* (or project, or practical) and its outcomes are not marked *Awaiting verification*.
- **No CBC PLE yet** (PR5): the PLE stays as it is; this is formative, Maple's own levels, never a national grade.

Codes are stable: a topic is `p7-mtc-03` (class, subject, topic number), its outcomes `p7-mtc-03-a`, `-b`, ….
Subject codes: `eng` English, `mtc` Mathematics, `sci` Integrated Science, `sst` Social Studies, `re` Religious
Education, `lln` Local Language, `cape` Creative Arts and Physical Education.

## 4. How it is stored (phase P1)

- **Migration** (`api/db/migrations/00072_primary_cbc_adaptation.sql`):
  - `curriculum_curriculumversion.basis`: `official` (the default; Lower Secondary) or `maple_adaptation`.
  - The nine books as `curriculum_source_documents` (verified: read against the PDFs).
  - The Primary version: *Uganda Primary (P4–P7) — Maple Competency-Based Adaptation*, curriculum NCDC (adapted by
    Maple), examinations UNEB, the Primary Leaving Examination (PLE), active, basis `maple_adaptation`; with the
    framework's Key Learning Outcomes, generic skills, values and cross-cutting issues, sourced to the framework.
  - `curriculum_topic` gains a code, term, periods, strand, competency, suggested activities, assessment strategy,
    source book and pages, and the framework elements it develops (`curriculum_topic_elements`).
  - `curriculum_subtopic` gains a code and position; `curriculum_topiccompetency` (a learning outcome) gains its
    subtopic, position, kinds and pages.
  - `learning_activities.syllabus_code` finds a syllabus's activity or project again; the function
    `learning_activity_outcomes_verified` says an activity's outcomes all come from imported topics.
  - Rolling back refuses while imported topics or outcomes exist, since lessons, schemes, activities and learners'
    evidence can hang off them.
- **Import** (`api/cmd/curriculum-import`, files embedded from
  `api/internal/curriculum/syllabus/data/ug-primary/<class>/<subject>.yaml`): a platform admin runs
  `DATABASE_URL=… go run ./cmd/curriculum-import [-only p7/mathematics] [-dry-run]`. It checks every class, subject,
  code, kind, element, page, activity and project before writing, writes a file in one transaction, never deletes
  (a topic or outcome taken out of a file is reported and kept) and running it again changes nothing twice. This is
  the import phase 2b of curriculum-cbc.md describes; Lower Secondary syllabuses use it when they are held. The
  shipped files are tested to pass every check (`internal/curriculum/syllabus`).
- **Shown in the pages that exist** (no new page):
  - the Curriculum page shows the Primary version labelled *Maple CBC Adaptation*, says what it is and that it is
    not an official curriculum document, and names its main source;
  - a topic in the Topic Explorer shows its competency, term, periods and the pages it is adapted from above its
    outcomes, labelled *Maple CBC Adaptation* instead of *Awaiting verification*; topics from a held syllabus come
    first, in its order;
  - the topic's Activity of Integration and the subject's Project Work appear under Activities of Integration and
    Project Work as *Maple CBC activity* and *Maple CBC project*;
  - schemes of work, exercises, coverage, the content queue and progress read the same topics and outcomes.

## 5. Phases

| Phase | Scope | Status |
|---|---|---|
Every phase adapts each subject with its topics' Activities of Integration and the subject's Project Work (§3).

| Phase | Scope | Status |
|---|---|---|
| P1. Foundation | Migration, import, version and sources, the pages labelled; P7 Mathematics adapted as the reference (11 topics, 54 outcomes, 11 Activities of Integration, 2 projects) | Built |
| P2. P7 | English (7 topics, 41 outcomes), Integrated Science (8, 42), Social Studies (10, 44), Religious Education (CRE 10 and IRE 15 topics, 79 outcomes), Local Language (8, 32), CAPE (24 topics in three strands, 63 outcomes), each topic with its Activity of Integration and each subject with two projects. A topic's strand (CRE or IRE, a CAPE strand) now reaches the learner: the Topic Explorer lists a subject in strands under each strand's name, numbered within it, and a topic's syllabus line leads with its strand (PR1, PR3) | Built |
| P3. P6 | Mathematics (12 topics, 56 outcomes), English (6, 34), Integrated Science (12, 57), Social Studies (5, 29), Religious Education (CRE 10 and IRE 15 topics, 77 outcomes), Local Language (9, 33), CAPE (23 topics in three strands, 83 outcomes; Cricket and Swimming as alternatives), each topic with its Activity of Integration and each subject with two projects; nothing new on the pages, which show P6 as they show P7 (PR3, PR6) | Built |
| P4. P5 | Mathematics (13 topics, 44 outcomes), English (8, 31), Integrated Science (12, 47), Social Studies (12, 37), Religious Education (CRE 10 and IRE 15 topics, 57 outcomes), Local Language (9, 30), CAPE (28 topics in three strands, 70 outcomes; Mini-Cricket and Swimming as alternatives), each topic with its Activity of Integration and each subject with two projects; nothing new on the pages, which show P5 as they show P6 (PR3, PR7) | Built |
| P5. P4 | English (8 topics, 24 outcomes), Integrated Science (12, 30), Social Studies (6, 19), each topic with its Activity of Integration and each subject with two projects; nothing new on the pages, which show P4 as they show P5 (PR8) | Built |
| P6. P4 Mathematics (N7a of [curriculum-ncdc.md](curriculum-ncdc.md)) | Mathematics (12 topics, 43 outcomes) from the Primary Four Mathematics Syllabus, with its source row (migration 00086), each topic's Activity of Integration on NCDC's score grid and two projects led by a driving question and ending in a presentation; Religious Education, Local Language and CAPE wait for the books (PR9) | Built |
