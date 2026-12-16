# Global curriculum and Kenya CBE: audit and build plan (16 Dec 2026)

Edwin's two specifications are kept word for word in `docs/global-curriculum-spec.md` (residence and curriculum are
separate, the chosen curriculum governs every academic feature, School Network stays global) and
`docs/kenya-curriculum-spec.md` (KICD CBE, Grades 4 to 12). This document is phase 1 of both: a read-only audit of
what Maple already has, what assumes Uganda, and the order the rest will be built in.

## 1. Rules carried over from both specifications

- **Residence never decides the curriculum.** Country of residence, curriculum, learning context (independent or
  school), billing country and time zone are separate, each edited on its own.
- **The server enforces academic boundaries.** Hiding records on the phone is not enough. Queries, direct links,
  downloads, counts, search and recommendations all apply the learner's curriculum.
- **School Network stays global.** Its own publication and privacy rules apply, not the academic filter.
- **Nothing is invented.** Kenyan topics, codes, dates, grading thresholds and combinations come from verified KICD,
  Ministry and KNEC sources. Until they are verified, the specification's figures are stored as draft test fixtures,
  never as published rules.
- **Only published curricula are offered at sign-up.** Kenya is published once its structure is in (decision 2 below).
- **Uganda keeps working as it does.** That covers grades P4 to S6, the existing grading, fees and the approved designs.
- **Development only.** Isolated local databases and sandbox payment providers, as `CLAUDE.md` requires.

## 2. What Maple already has (checked on the integration branch, 16 Dec 2026)

### 2.1 Curriculum structure

| Specification entity | Maple today | Gap |
| --- | --- | --- |
| `curricula` | `curriculum_curriculumtrack` (id, name, country_id, display_name). One row: `NCDC`, shown as "Uganda CBC" | No stable code (`UG_CBC`, `KE_KICD_CBE`), no aliases, no publication status. `country_id` is not null, so a curriculum with no single country (Cambridge, IB) can't be stored. |
| `curriculum_versions` | `curriculum_curriculumversion`: label, status (draft → active → archived), basis (official or Maple adaptation), curriculum and exam authority, qualification, source document, effective date. One version per education level. | Good fit. Needs a cohort applicability field for Kenya's dated cohorts. |
| `curriculum_jurisdictions` | `curriculum_country` (one row: UG) | Needs many-to-many between curricula and countries. |
| `education_levels`, `grade_levels` | `curriculum_educationlevel` and `curriculum_classlevel` (`internal_canonical_grade`, `offered`) | `offered` mixes "shown" with "open for enrolment". Kenya needs structural presence, verified coverage, preview and enrolment as separate states, plus a calendar group. |
| `curriculum_subjects`, topics, outcomes | `curriculum_subject`, `curriculum_topic` (versioned), `curriculum_subtopic`, `curriculum_topiccompetency`, `curriculum_framework_elements`, `curriculum_assessment_constructs` | Fits the Strand → Sub-strand → Specific Learning Outcome tree. It also needs suggested lessons, Key Inquiry Questions and values. |
| Subject choice rules | `curriculum_subjectcombination` (class level, subject, `is_core`) and `curriculum_subjectselectionrule` (JSON per curriculum) | Kenya's slots need choice groups (one language route, one religious education option) and Senior School pathways, tracks and dated combination codes. |
| `assessment_frameworks`, `grading_policies` | Uganda's scheme in `reports/bands`, `curriculum_subject_assessments`, `education_level_exams` | Needs versioned grading policies with bands and component weights: Kenya's EE/ME/AE/BE, KJSEA's 20/20/60 and KCBE's 15/15/70. |
| `academic_calendars` | School terms (`periods.sql`, `timetable.sql`), set by each school | No curriculum-level calendar with groups (Kenya's Primary/Junior and Senior groups). |
| Source documents and review | `curriculum_source_documents`, syllabus importer (`internal/curriculum/syllabus`, YAML, dry run), four-stage library review | Reusable for KICD imports. Needs a JSON import contract with checksum-bound commit, through Command. |
| `resource_curriculum_mappings` | Exists: content item or past paper → curriculum version, class level, subject, topic | Needs an approval state per mapping. An approved Uganda mapping must not show the asset to Kenya learners. |

### 2.2 The learner's academic context

- **Residence:** `account_setups.home_country` (added by 323f3b36) is where the learner lives. `accounts_user.country_code`
  is set at sign-up and read only by the site statistics and Trust Hub author country. There is no time zone and no
  billing country.
- **Enrolment:** `account_setups` holds one row per account: curriculum (`track_id`), class level, plus
  `account_setup_subjects`. That is a single enrolment. School learners are placed by `classes_classenrollment` →
  `classes_class` → class level → education level → curriculum.
- **No shared context service.** Each Go package works out "which curriculum" on its own, or doesn't. Only three query
  files read `account_setups` (curriculum, subjects, co-curricular).

### 2.3 Which learner features are scoped today

| Feature | How it is scoped now | Isolation gap |
| --- | --- | --- |
| Subjects, topic workspace, exercises | Class level and curriculum version | Scoped through class level. Fine while each class level belongs to one curriculum. |
| Library | Class level, school | Scoped by class level. Shared assets lack per-curriculum approval. |
| Live classes and lessons | Class enrolment | Scoped. |
| Video lessons | Subject, class level (1 query) | Partly. Recordings have no curriculum. |
| Catalogue and Explore | Free-text `board` (UNEB, KCSE, IGCSE, WAEC, Cambridge, Any) | Not scoped. Explore lists every board, and the approved design shows curriculum chips. |
| Past papers | Free-text `board` (uneb-ple, uneb-uce, kcse, igcse, waec) | Not scoped. No link from exam body to curriculum. |
| Practice papers | Free-text `curriculum` | Not scoped. |
| Open classes, teacher courses, bootcamps | Free text or none | Not scoped. |
| Tutoring, careers, Career Compass | None | Not scoped. Career Compass has no curriculum or qualification input. |
| Mastery and Python analytics | Learner, subject | Not partitioned by curriculum version (fine with one curriculum, wrong with two). |
| Offline packages | Learner, resource | No enrolment binding. |
| Search | No dedicated academic search endpoint. Pages filter their own lists. | Needs a scoped search when one is built. |
| School Network | Global, own privacy rules | Already matches the specification's "global" rule. |

### 2.4 Uganda assumptions in code

- **Go:** "UG" hard-coded in 7 files (sign-up defaults, onboarding, institutions, teacher courses). Africa/Kampala or EAT
  in about 57 files, mostly reminders, timetables and reports. UGX amounts in about 134 files: money, which the
  billing-country work handles separately and this plan leaves alone. NCDC appears about 100 times, almost all as
  attribution in syllabus files, which stays.
- **App:** 'UG' in 29 files, Africa/Kampala in 19, UNEB in 59 (many are exam names, which are correct). Cache keys are
  flat, such as `['library']` and `['lessons']`. Logout clears the whole cache, which is enough for one curriculum per
  account but not for switching between curricula.

## 3. Decisions Maple needs from Edwin

1. **Explore's curriculum chips (decided 16 Dec 2026).** Edwin agreed: the chips show only the curricula the learner
   is enrolled in (one chip today), and other countries' schools are reached through School Network. He also decided
   that everything academic is tied to a curriculum: catalogue items, past papers, practice papers, open classes,
   teacher courses, recordings, tutoring and Career Compass.
2. **Kenya at sign-up (decided 16 Dec 2026).** Edwin chose to publish Kenya as soon as its Grades 4 to 12 structure
   exists, so learners can pick it at sign-up before the KICD sources are verified. Pages with no Kenyan content yet say
   so, and Kenyan rules taken from the specification stay marked unverified until checked against KICD and KNEC.

## 4. Build order

Each step ends with tests, a commit on PR 60 and screenshots for anything visible.

| Step | What it builds | Specification parts |
| --- | --- | --- |
| G1 | This audit | Global 32, Kenya 2 |
| G2 | Curriculum identity: stable codes and aliases, publication status, curricula without one country, jurisdictions. Profile: residence and time zone on the account. Sign-up lists only published curricula. | Global 2, 4, 25.1. Kenya 3 |
| G3 | Built. `internal/academic` resolves the account's academic context from its own records (own set-up first, then school classes, where the school's class is authoritative): curriculum, version, level, class, school, today's term, learning context, residence and time zone. `GET /api/v1/academic-context/`; a request may name its curriculum by `X-Maple-Curriculum` or `?curriculum=`, refused (403) unless the account studies it; none at all is 409 `choose_curriculum`. The Subject Library, progress and portfolio show one curriculum at a time. G4 moves every other academic list onto the same resolver. | Global 5, 26 |
| K1 | Built (migration 00287). Kenya CBE (KE_KICD_CBE, old name KICD_CBC) is published for sign-up per decision 2: Upper Primary G4 to G6 and Junior School G7 to G9 open, Senior School G10 to G12 modelled but closed until its official pathway combinations are recorded. Nothing below Grade 4. Kenya's learning areas are its own subjects (KE_ codes), fixed areas compulsory, one religious education option, Kenya Sign Language only in place of Kiswahili where a school arranges it. Versions stay drafts and every rule is marked unverified. Command's Coverage Centre now covers one curriculum at a time (`?curriculum=`). | Kenya 1, 5 |
| G4 | Catalogue, past papers, practice papers, open classes, teacher courses and recordings get a curriculum link in place of free-text boards. Unmapped items leave academic lists until mapped. Explore follows decision 1. G4a built: migration 00288 ties catalogue items, past papers and practice papers to a curriculum by their board (`curriculum_board_links`, kept in step by a trigger; KCSE, Kenya's legacy 8-4-4 system, stays unmapped; Any is for any curriculum). `GET /api/v1/learner/catalogue/` gives Explore the learner's curriculum's items with the curricula they study as its chips, and the exam simulator offers, opens and saves only their curriculum's practice papers. G4b built: migration 00289 ties open classes to a curriculum (by board, or given directly; the design's board-less classes are Uganda's), learners list, save and join only their curriculum's open classes while the public homepage keeps every class, and a teacher's course built for a class is listed for that class's curriculum. Recordings belong to class lessons, so they already follow the learner's classes. | Global 6, 8, 9, 12, 15 |
| G5 | Per-curriculum approval of resource mappings: a shared asset shows only where its mapping is approved. | Global 8, Kenya 10 |
| K1b | Built (migration 00290). Edwin asked to research and verify against KICD (16 Dec 2026). The Grades 4 to 9 learning areas match KICD's Upper Primary and Junior School curriculum design pages, so their rules now cite KICD as verified. Senior School G10 to G12 opens from KICD's own documents: the Grade 10 addendum to the Orange Book (https://kicd.ac.ke/wp-content/uploads/2025/12/DOC-20251216-WA0023.pdf) and the Senior School Designs page. Seven learning areas: four core (English, Kiswahili or Kenyan Sign Language where arranged, Essential Mathematics or Core Mathematics for STEM, Community Service Learning) and exactly three electives from the subjects KICD lists under its three pathways (STEM, Social Sciences, Arts and Sports Science), recorded as a `pathways` rule. At sign-up Core Mathematics is a choice that takes Essential Mathematics' place and is not counted as an elective. Not recorded: the Ministry of Education's numbered combinations, which live on its school selection portal and are not a public KICD or KNEC document; no trio of electives is refused for not being on that list. KNEC's KJSEA weighting (KPSEA 20%, Grades 7 to 8 SBA 20%, KJSEA 60%) is reported only by the press so far, not on knec.ac.ke, and stays unrecorded. | Kenya 5.3 |
| A1–A8 | Kenya's national assessment chain (KPSEA, KJSEA, KCBE; KCSE kept as the legacy 8-4-4 track) from Edwin's specification of 16 Dec 2026: plan, sources and status in `docs/kenya-assessment-chain.md`. A1 built (migration 00291): `national_exams` and `national_exam_classes`, each Kenyan class shows its exam, KCSE can be bound to no CBE class. | Edwin, 16 Dec |
| K2 | Kenya onboarding: grade, required subjects as read-only chips, language and religious education choices, Senior pathway and combination step. Idempotent confirmation through a preview → confirm pair. | Kenya 5, 7, 13 |
| K3 | Grading policies: versioned bands and weights (EE/ME/AE/BE, KJSEA, KCBE), decimal arithmetic. Missing evidence gives an incomplete result. | Kenya 9 |
| K4 | Curriculum calendars with groups (draft 2027 fixtures). | Kenya 8 |
| K1c | Research (16 Dec 2026, Edwin asked for every KICD subject by level, grade and term): `docs/kenya-kicd-subjects.md` lists each grade's subjects with the strands and sub-strands read from KICD's own 209 designs, each linked. KICD gives strands, sub-strands, suggested lessons and lessons per week, but no term or semester split, so any term placement in Maple is Maple's own. Machine-read. Loaded (Edwin, "add them to the db and map to curriculum"): the 104 designs read whole, as each grade's strands (topics of its Kenya CBE version) and sub-strands (subtopics, with suggested lessons, migration 00296) through `curriculum-import -set ke-cbe`; the rest wait for a hand check, listed in that doc. | Edwin, 16 Dec |
| K5 | KICD import through Command: JSON contract, dry run, checksum-bound commit. | Kenya 4, 6 |
| G6 | Career Compass, mastery and Python analytics partitioned by curriculum version. | Global 13, 14 |
| G7 | Cache keys carry the academic context. Offline packages are bound to the enrolment. | Global 28, 29 |
| G8 | Command: curriculum management and the content coverage dashboard. | Global 31, Kenya 15 |
| G9 | Extensions: several curricula per account, international classrooms and global study squads. | Global 17, 18, 20 |
| G10 | Acceptance suites (Global 33 to 36, Kenya 16) on web, iOS and Android, plus the load test. | Global 30, 33–36 |

Steps G2 to K5 come first because every later step depends on a curriculum having an identity and a resolvable context.
