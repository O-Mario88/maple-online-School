# Uganda NCDC library: Primary 4 to Senior 6

Edwin supplied NCDC's documents (107 PDFs, 10,443 pages, `~/Desktop/books`) on 2026-12-07 and asked for them to be
integrated properly: the curriculum frameworks, the subject syllabuses, the textbook prototypes and the assessment
frameworks. Maple teaches **Primary 4 to Senior 6**. Nursery and P1–P3 are taken out. Primary keeps its topics and
is taught and assessed the competency-based way ([curriculum-primary.md](curriculum-primary.md)).

This plan places every document, sets the order of the work, and records what the documents leave open. It extends
the two plans already running:

- [curriculum-cbc.md](curriculum-cbc.md): Lower Secondary (S1–S4), whose phase 2b (syllabus import) was waiting for
  these syllabuses.
- [curriculum-primary.md](curriculum-primary.md): Primary (P4–P7), Maple's adaptation of the NCDC primary books.

## 1. Rules

1. **Official stays official.** A Lower or Advanced Secondary topic, outcome, construct or grading rule is marked
   official only when it comes from a held NCDC document, with its source and page. Anything else reads as Maple's
   or as awaiting verification, as the CBC plan already requires.
2. **Primary is Maple's adaptation.** It keeps the NCDC primary topics and is never shown as an official NCDC
   curriculum.
3. **Copyright.** The documents are NCDC copyright. Maple stores their structure: codes, topic and outcome
   statements as data, rules, tables and page references. It writes its own activities, items and books. It never
   republishes a syllabus, textbook, teacher's guide or sample item as a resource.
4. **One catalogue.** Everything extends the existing `curriculum_*` tables, the syllabus import
   (`cmd/curriculum-import`) and the existing pages. There are no parallel catalogues and no new pages.
5. **Values are never scored, and activity is never competency.** These rules carry over from the CBC plan.

## 2. What was supplied

Text was extracted from all 107 files. Nine had a scrambled text layer and were read with on-device OCR (PDFKit
render plus Vision). Thirteen files are duplicates.

| Kind | Documents | Level | Use |
|---|---|---|---|
| Curriculum framework | Lower Secondary Curriculum Framework (2019, already held); Early Childhood Learning Framework (2005) | S1–S4; Nursery | Lower Secondary framework already in use. ECD not used: Nursery is out of scope. |
| Lower Secondary syllabuses (mainstream, 2019) | Agriculture, Arabic, Art and Design, Biology, Chemistry, Nutrition and Food Technology, General Science, History and Political Education (2019, reissued June 2023), ICT, Physical Education, Physics, Technology and Design | S1–S4 | Official topics, competencies and outcomes (N3) |
| Lower Secondary Accelerated Education Programme syllabuses | Levels 1–2: 2019 (Biology, Chemistry, CRE, English, Geography, History, Mathematics, Physics); revised 2023 (Biology, Chemistry, CRE, English, Geography, History, ICT, Mathematics, Physical Education, Physics); Social Studies Levels 2–3 | Out-of-school learners | Not the S1–S4 class syllabus (NR1) |
| Lower Secondary assessment | Sample assessment items S1–S2 (2022): Biology, English, General Science, ICT, Literature, Mathematics, Nutrition and Food Technology, Physical Education, Physics, Technology and Design, and one more set; Guidelines on Project-Based Learning (2024) | S1–S2 | Activity of Integration item format and Project Work standards (N4) |
| Lower Secondary textbooks | S1 prototypes: Agriculture, Biology, CRE, Geography, General Science, Nutrition and Food Technology, Technology and Design; teacher's guides: Biology, Geography, Physics; S4 History and Political Education learner's book (2021); Textbook Specification | S1–S4 | How Maple's own books and teacher guides are built (N6) |
| Lower Secondary school life | Guidelines on school time 2:55–4:30 pm (co-curricular, 2024); Integration of Guidance and Counselling | S1–S4 | Co-curricular records and guidance (N8) |
| Advanced Secondary Curriculum (2025) | Syllabuses: Agriculture, Biology, Chemistry, Clothing and Textile, CRE, Economics, Entrepreneurship, Foods and Nutrition, Geography, General Paper, Subsidiary Mathematics; ICT extract | S5–S6 | Official topics and outcomes (N5) |
| Advanced Secondary assessment | Assessment Framework for the Advanced Secondary Curriculum (2026); subject assessment guidelines (2026): Agriculture, Biology, Chemistry, Clothing and Textile, CRE, Economics, Food and Nutrition, ICT, Literature, Principal Mathematics | S5–S6 | Constructs, papers, rubric, performance levels and grades (N5) |
| Advanced Secondary, previous | Teaching syllabuses, Uganda Advanced Certificate of Education (2013, five volumes); Entrepreneurship Education A-level syllabus and teacher's guide (2011–2012) | S5–S6 | Superseded by the 2025 curriculum: reference only |
| Primary | P4 English, Integrated Science, Mathematics and Social Studies (2009–2010); P6 Set One (2010); P4 Kiswahili Syllabus Training Manual (2022) | P4–P7 | Primary adaptation (phases P5–P6 of the primary plan) |
| NCDC practice | Translation Guidelines (2024); Terminology Development Handbook; Materials Quality Assurance: Illustration and Layout | All | Local Language and translation work; Maple's book quality review (N6) |

### What the library does not hold

- **Lower Secondary, mainstream:** English, Mathematics, Geography, CRE and IRE, Entrepreneurship, Kiswahili,
  Literature in English, Performing Arts, Local Languages and the foreign languages.
- **Lower Secondary assessment:** the Lower Secondary assessment framework and UNEB's Uganda Certificate of
  Education (UCE) guidelines.
- **Advanced Secondary:** the syllabuses for Physics, Principal Mathematics, History, Literature, ICT (full),
  Arabic, Chinese, Art and Design, the languages, Technical Drawing, Wood Work and the rest of the 29 subjects. It
  also lacks assessment guidelines for the 19 subjects not listed above.
- **Primary:** P4 Religious Education, Local Language, and Creative Arts and Physical Education.

Until these come, those subjects keep today's catalogue topics, read as awaiting verification.

## 3. The Advanced Secondary assessment model (Assessment Framework 2026)

The rules Maple applies to S5–S6, with pages from the framework:

- **Formative assessment:** during learning, by observation, conversation and the learner's work (pp. 2–3). Maple
  already records it through activities and teacher feedback.
- **Activity of Integration at the end of every topic:** scenario-based, integrating the topic with earlier ones.
  It replaces beginning-, mid- and end-of-term tests at school. Its scores are reported to parents but **never
  count towards UNEB grading** (p. 3).
- **End of cycle:** UNEB, scenario-based, organised by **assessment constructs**. A construct is a unifying concept
  grouping related topics and their outcomes. Each subject has its constructs and papers (Table 1, pp. 4–11): for
  example Biology 4 constructs and 2 papers, Subsidiary Mathematics 4 and 1, Technical Drawing 4 and 3.
- **Scoring:** an analytic rubric. Each **basis of assessment** scores 4 to 1 in the generic rubric (Table 2,
  pp. 12–14: interpretation of the task, generating ideas, connecting ideas, coherence, informed judgement). An
  item's maximum and minimum follow from how many bases it has (pp. 14–15).
- **Performance levels:** Exceptional, Outstanding, Satisfactory, Basic and Elementary. The score range is split
  into five intervals (Tables 3–4, pp. 15–16).
- **Grades:** each construct's level carries a weight from 5 down to 1 (Table 5). The subject grade is the average
  weight: A 4.6–5.0, B 3.7–4.5, C 2.8–3.6, D 1.9–2.7, E 1.0–1.8 (Table 6, p. 18). The learner's report keeps a
  descriptor per construct alongside the grade.

Lower Secondary keeps its own model (curriculum-cbc.md): an Activity of Integration per topic with Maple's three
formative levels, and Project Work. The Lower Secondary scale is confirmed against the 2022 sample items in N4.
Primary follows Lower Secondary at primary level.

## 4. Review register

| # | Where | The question | Maple's handling until decided |
|---|---|---|---|
| NR1 | Lower Secondary English, Mathematics, Geography, CRE | Only the Accelerated Education Programme syllabuses are held for these. They compress S1–S4 into two levels for out-of-school learners. | Not imported as the S1–S4 syllabus. The mainstream syllabuses are requested. The AEP books may be used to check topic names. |
| NR2 | Advanced Assessment Framework, p. 11 | The text says each basis is scored out of five on a five-level scale. The rubric (Table 2) and worked examples (pp. 15–16) score 4 to 1, with the maximum four times the number of bases. | Maple follows the rubric and the worked examples (4 to 1). |
| NR3 | Advanced Assessment Framework, Table 4 | The "optimised range" for six bases overlaps and exceeds the maximum (Outstanding 21–26 of 24). | Maple uses the plain range of scores column. |
| NR4 | History and Political Education | The 2019 syllabus was reissued in June 2023. | The 2023 issue is the source. |
| NR5 | Advanced Secondary, 2013 and 2011–2012 syllabuses | Superseded by the 2025 curriculum. | Reference only, never imported. |
| NR6 | Nursery and P1–P3 | Maple no longer teaches them. Existing classes and records made on them remain. | Levels kept but not offered (N1). Nothing new is made on them. |

## 5. Phases

Each phase ships on its own, in order. When one is built, the next starts.

| Phase | What it does | Status |
|---|---|---|
| N1. Classes P4 to S6 | Nursery and P1–P3 leave the programme, the set-up, the classes a school can open, the public curriculum and the library's level buttons. Their rows stay, so earlier records keep their class (NR6). | Built |
| N2. Source library | Every held document becomes a source of its level with its kind (framework, syllabus, assessment framework, assessment guidelines, sample items, prototype, teacher's guide, guideline). The Advanced Secondary Curriculum 2025 becomes a draft version of its level with its subject constructs and papers (Table 1). P4 Mathematics joins the Primary sources. The Curriculum page lists what is held and what is awaited. | Next |
| N3. Lower Secondary syllabuses | CBC phase 2b. Import the twelve mainstream syllabuses held, S1–S4: topics with term and periods, competencies, learning outcomes, suggested activities and sample Activities of Integration, all official with their pages. Sciences first (Biology, Chemistry, Physics, General Science), then History and Political Education, ICT, Physical Education, Agriculture, Nutrition and Food Technology, Technology and Design, Art and Design, Arabic. | Planned |
| N4. Lower Secondary assessment | The 2022 sample items set the Activity of Integration item format (scenario, support material, task, scoring guide) for Maple's builder and its own items. The Project-Based Learning guidelines set the Project Work standards and assessment. | Planned |
| N5. Advanced Secondary curriculum | Import the eleven 2025 syllabuses held. Map topics to constructs. Bring in the Assessment Framework: an end-of-topic Activity of Integration scored by bases of assessment (4 to 1), performance levels, construct weights and the A–E subject grade with construct descriptors. Use the ten subject guidelines' grade descriptors and sample-item rubrics. School scores are never presented as UNEB results. | Planned |
| N6. Textbooks and teacher's guides | From the Textbook Specification and the S1 prototypes: the structure Maple's own learner books and teacher guides follow (chapter opening, activities, Activity of Integration, glossary, teacher notes), checked in the content development queue (CBC 7b) and the library review (6c). Quality checks follow NCDC's illustration and layout process. | Planned |
| N7. Primary completed | P4 Mathematics (primary plan P6). Primary Activities of Integration and projects checked against the Lower Secondary item format from N4. P4 Kiswahili stays guidance until Maple offers the subject. | Planned |
| N8. School life | Co-curricular time (2:55–4:30 pm) recorded and reported as the guideline sets out. Guidance and counselling integration for staff. | Planned |

## 6. N1: what this change builds

- **Migration 00073** adds `curriculum_classlevel.offered`. It is false for Baby, Middle and Top Class and P1–P3
  (`internal_canonical_grade < 4`).
- **Queries** read only offered classes:
  - the class list (`ListClassLevels`) and the curriculum tree (`TreeRows`);
  - the programme a learner and a school choose from (`ProgrammeRows`), so the Nursery level leaves it;
  - the set-up check (`ClassInCurriculum`), which refuses a P1–P3 or Nursery class;
  - opening a school class (`ClassLevelOffered`), which answers that Maple teaches Primary 4 to Senior 6;
  - the public site's first and last class of a level, which now reads P4–P7.
- **The app:**
  - the library's level buttons run Primary 4 to Senior 6;
  - the teacher application and the public catalogue say "Primary (P4–P7)";
  - the school set-up banner says "Primary 4 to Senior 6".
  - An item made earlier for a nursery class still reads "Nursery".
- **Not changed:** the Command Center's Curricula design sample, which manages any country's frameworks, and the
  design build's sample data.

### Checks

- The programme lists Primary, Lower Secondary and Advanced Secondary, with P4–P7 and S1–S6 and no Nursery or
  P1–P3 class.
- A set-up on P3 or a Nursery class is refused, and nothing is saved.
- A school cannot open a Baby Class, P1 or P3 class, and can open P4 and S6 classes.
- The library offers Primary 4 to Senior 6.
