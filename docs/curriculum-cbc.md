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
| Reader | `/learn/library/[id]`: continuous vertical scrolling, contents, search, highlights, notes, bookmarks, place kept across devices, Save Offline ([library-reader.md](library-reader.md)). | Already meets §20's reader list; the design build's sample reader still to move. |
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
| 2b. Syllabus import | §12–14, 83 | Subtopics, competencies and learning outcomes per class and subject, each with source, page, verification status, reviewer and date; an import a platform admin runs from a verified syllabus | Waits for the syllabuses (§3) |
| 3. Resource mapping | §19–24, 64, 84 | Many-to-many resource ↔ topic/outcome mappings (chapters and questions too), alignment status, the classification of existing resources, legacy paper labels | Built 2026-12-05 (§7); learner-facing use in phase 4 |
| 4. Learning experience | §38–43, 85 | Topic workspace, subject tabs for Activities of Integration and Project Work, related resources by shared outcome, the design build's sample reader moved to the new reader | After 3 |
| 5. Competency-based activities | §25–30, 35–36, 86 | Exercises, the Activity of Integration workspace (the Dec 2026 "Solving Our School's Water Problem" design: scenario, task, generic skills, expected evidence, Save Draft, Start Activity), the Project Work workspace (milestones, evidence, journal, feedback), practical activities, a rubric engine, competency evidence | After 4; official rules wait for §3's guidance |
| 6. Teacher and school workflows | §9, 44–48, 87 | Curriculum-first publishing, alignment review, school subject offerings, approved accommodations (General Science, Sign Language), schemes of work, lesson plans | After 5 |
| 7. Analytics and portfolios | §50–58, 88 | Coverage matrix (resource types and outcomes per topic), content development queue, learner portfolio, competency progress kept apart from completion, parent and school reporting | After 6 |
| 8. Testing and migration | §63–65, 71–81, 89 | Migration dry run with mapping tables and rollback, the CBC/RES/NAV test tables on desk, phone web and devices, the implementation report | Runs with each phase; the full report at the end |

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
  Past Papers page are phase 4; the coverage matrix and content queue built from mappings are phase 7.
- Teachers proposing mappings for a reviewer, and school-level review, are phase 6.
- Topics and outcomes to map to come from the syllabuses (phase 2b); until then most mappings stop at the subject.

## 8. Held, and why

- Official topics and learning outcomes: no NCDC syllabus is held yet (§3).
- UCE weightings, Activity of Integration frequency and project rules: no UNEB or NCDC assessment guidance is held.
- Approving General Science or Sign Language for a learner: needs the school accommodation workflow (phase 6) and
  must stay visible only to authorised staff.
- Curriculum coverage figures: the coverage matrix is built in phase 7 from real mappings; the reference's
  percentages are illustrative and are not shown.
