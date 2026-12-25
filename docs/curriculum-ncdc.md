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
render plus Vision). Eight files are copies of another, so the library holds 99 distinct documents (N2 lists
each one).

| Kind | Documents | Level | Use |
|---|---|---|---|
| Curriculum framework | Lower Secondary Curriculum Framework (2019, already held); Early Childhood Learning Framework (2005) | S1–S4; Nursery | Lower Secondary framework already in use. ECD not used: Nursery is out of scope. |
| Lower Secondary syllabuses (mainstream, 2019) | Agriculture, Arabic, Art and Design, Biology, Chemistry, Nutrition and Food Technology, General Science, History and Political Education (2019, reissued June 2023), ICT, Mathematics (2019, ISBN 978-9970-00-111-8, taken from NCDC's website on 24 Dec 2026), Physical Education, Physics, Technology and Design | S1–S4 | Official topics, competencies and outcomes (N3). Mathematics: Senior One imported, S2–S4 to follow. |
| Lower Secondary Accelerated Education Programme syllabuses | Levels 1–2: 2019 (Biology, Chemistry, CRE, English, Geography, History, Mathematics, Physics); revised 2023 (Biology, Chemistry, CRE, English, Geography, History, ICT, Mathematics, Physical Education, Physics) | Out-of-school learners | Not the S1–S4 class syllabus (NR1) |
| Lower Secondary assessment | Sample assessment items S1–S2 (2022): Biology, English, General Science, ICT, Literature, Mathematics, Nutrition and Food Technology, Physical Education, Physics, Technology and Design, and one more set; Guidelines on Project-Based Learning (2024) | S1–S2 | Activity of Integration item format and Project Work standards (N4) |
| Lower Secondary textbooks | S1 prototypes: Agriculture, Biology, CRE, Geography, General Science, Nutrition and Food Technology, Technology and Design; teacher's guides: Biology, Geography, Physics; S4 History and Political Education learner's book (2021); Textbook Specification | S1–S4 | How Maple's own books and teacher guides are built (N6) |
| Lower Secondary school life | Guidelines on school time 2:55–4:30 pm (co-curricular, 2024); Integration of Guidance and Counselling; Digital Content for Teacher Support, Module 4: Assessment in CBC | S1–S4 | Co-curricular records, guidance and teacher support (N4, N8) |
| Advanced Secondary Curriculum (2025) | Syllabuses: Agriculture, Biology, Chemistry, Clothing and Textile, CRE, Economics, Entrepreneurship, Foods and Nutrition, Geography, General Paper | S5–S6 | Official topics and outcomes (N5) |
| Advanced Secondary assessment | Assessment Framework for the Advanced Secondary Curriculum (2026); subject assessment guidelines (2026): Agriculture, Biology, Chemistry, Clothing and Textile, CRE, Economics, Food and Nutrition, ICT, Literature, Principal Mathematics | S5–S6 | Constructs, papers, rubric, performance levels and grades (N5) |
| Advanced Secondary, previous | Teaching syllabuses, Uganda Advanced Certificate of Education (2013, five volumes); General Paper and Subsidiary Mathematics, revised editions (2020); Entrepreneurship Education A-level syllabus, teacher's guide and learner's book (2011–2012) | S5–S6 | Superseded by the 2025 curriculum: reference only (NR5) |
| Primary | P4 English, Integrated Science, Mathematics and Social Studies (2009–2010); P6 Set One (2010); P4 Kiswahili Syllabus Training Manual (2022); Accelerated Education Programme Social Studies, Levels 2–3 | P4–P7 | Primary adaptation (phases P5–P6 of the primary plan). The Kiswahili manual and the AEP Social Studies are reference only. |
| NCDC practice | Translation Guidelines (2024); Terminology Development Handbook; Materials Quality Assurance: Illustration and Layout | All | Local Language and translation work; Maple's book quality review (N6) |

### What the library does not hold

- **Lower Secondary, mainstream:** English, Geography, CRE and IRE, Entrepreneurship, Kiswahili,
  Literature in English, Performing Arts, Local Languages and the foreign languages.
- **Lower Secondary assessment:** the Lower Secondary assessment framework and UNEB's Uganda Certificate of
  Education (UCE) guidelines.
- **Advanced Secondary:** the 2025 syllabuses for 19 of its 29 subjects, among them Physics, Principal and
  Subsidiary Mathematics, History, Literature, Subsidiary ICT, Arabic, Chinese, Art and Design, the languages,
  Technical Drawing and Wood Work. It also lacks assessment guidelines for the 19 subjects not listed above.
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
formative levels, and Project Work. The Lower Secondary scale is confirmed against the 2022 sample items in N4 (section 10).
Primary follows Lower Secondary at primary level.

## 4. Review register

| # | Where | The question | Maple's handling until decided |
|---|---|---|---|
| NR1 | Lower Secondary English, Mathematics, Geography, CRE | Only the Accelerated Education Programme syllabuses are held for these. They compress S1–S4 into two levels for out-of-school learners. | Not imported as the S1–S4 syllabus. The mainstream syllabuses are requested. The AEP books may be used to check topic names. Mathematics is settled: the mainstream syllabus (2019) came from NCDC's website on 24 Dec 2026, and Senior One to Senior Four are imported from it (migration 00370; `s1` to `s4/mathematics.yaml`, 45 topics and 213 outcomes; S2–S4 on 25 Dec 2026). |
| NR2 | Advanced Assessment Framework, p. 11 | The text says each basis is scored out of five on a five-level scale. The rubric (Table 2) and worked examples (pp. 15–16) score 4 to 1, with the maximum four times the number of bases. | Maple follows the rubric and the worked examples (4 to 1). |
| NR3 | Advanced Assessment Framework, Table 4 | The "optimised range" for six bases overlaps and exceeds the maximum (Outstanding 21–26 of 24). | Maple uses the plain range of scores column. |
| NR4 | History and Political Education | The 2019 syllabus was reissued in June 2023. | The 2023 issue is the source. |
| NR5 | Advanced Secondary, 2013 and 2011–2012 syllabuses | Superseded by the 2025 curriculum. | Reference only, never imported. |
| NR6 | Nursery and P1–P3 | Maple no longer teaches them. Existing classes and records made on them remain. | Levels kept but not offered (N1). Nothing new is made on them. |
| NR7 | Advanced Secondary assessment guidelines (2026) | Five of them print the ISBN of a 2023 Accelerated Education Programme syllabus (Chemistry, CRE, Food and Nutrition, Literature), or one that differs only in its prefix (Clothing and Textile). | Each is kept as its own document with the ISBN as printed and a note. The ISBN is not used to identify a document. |
| NR8 | Lower Secondary syllabuses, learning outcomes | A few outcomes print no kind, an unclosed or broken one, or a kind the syllabus does not define for outcomes: Biology 1.3.2 g and 10.2 e print none, 1.5 c prints "(a)", 4.1 b prints "(s", 5.1 e prints "(u, v/a)" and 11.2 d prints "(u, a)"; Chemistry 16 e prints none, 12 b prints "(u, g s)" and 12 c prints "(u, v/a)". Chemistry 1.2 also skips the letter d, and its 2.1 e repeats 2.1 b word for word. Physics prints values and attitudes as "v/a" throughout; its S1 1 a closes its kinds twice, its S1 Heat Transfer is headed "Topic 4" in sixth place, its S2 topic 1 letters its outcomes a to d twice with d printed twice, and its S3 Sound Waves prints one outcome with no letter. General Science restarts its lettering for each part of most topics (up to seven runs in a topic) and names two of the parts (S1 Measurement and Density); its S1 10 a prints empty brackets, S2 1 d and S4 5 a print no kind, S2 4 a prints "(k,)", and S3 3 h and i are printed twice, the first i with "(u, )". History and Political Education prints each kind in its own brackets, often prints "a" beside other kinds, and prints 53 of its 193 outcomes with no kind; it letters S3 Local Government Systems' third outcome a again, names sub-topics in five topics (S1 Local and External Trade Contacts, S2 World Wars, S4 Pan-Africanism, the Liberation of South Africa, and Peace and Conflict Resolution), dates the Uganda crisis 1967 in S3 7 a and b and 1966 in c, and prints an outcome-like line among S4 2.1's activities. Nutrition and Food Technology also prints "a" beside other kinds, prints S4 Nutrition and the Life Cycle a with no kind and S2 Lipids b's kinds as "(u.s)"; it leaves S1 Introduction's seventh outcome unlettered, restarts S1 Kitchen Equipment and Planning's lettering for kitchen planning, prints a stray "planning a kitchen (u, s)" after S1 Safety in the Home e, prints S2 Processing and Preservation of Fruits' g before f, and heads its seventh topic "Topic 6" under Nutrients where the planner says Value Addition. Technology and Design prints S1 Health, Safety, Security and Environment d and S4 Maintenance and Repair of Simple Machines b with no kind and S3 Building Drawing b's kinds as "(k, u. s)", and letters S2 Engineering Materials' two outcomes d and e. Art and Design prints S1 Multimedia: Collage a, S2 Introduction to Painting a, S2 Ancient Roman Art d, S3 Relief Sculpture a and S3 Drawing from Landscape a with no kind, S1 Ancient Egyptian Art c with no kind and a stray "(k, u,)" after d, S2 The Graphic Art Language d's kinds unclosed and "a" in both S1 Basketry topics; it letters S1 Basketry II d to f, S3 Study of the Human Figure d and e and S4 Making and Presenting a Portfolio c and d, and heads S1 Exploring Space, Line and Shape Drawing and Painting where the planner says Art Theory. Arabic prints S1 School Compound g with no kind, its d as "(g.s)", values and attitudes as "v/a" or "v,a", and S4 Transport h and k with their kinds closed twice; its S4 Transport headings name the theme Transport and Communication where the planner says Transport. Physical Education prints S2's fifth and sixth topics as 11.1 and 11.2 and S3's twelfth as 22.1; it omits the theme from six headings (S3 Badminton and Intermediate Hockey, Cricket and Basketball; S4 Swimming Techniques, Variation in Aerobics Sessions and Lifesaving Techniques in Swimming) and the periods from S2 Factors in Performance of Physical Activities, whose c breaks off after "recognize"; it prints S3 PE and Sports at National and International Level b and the three S4 Practical Assessment outcomes with no kind, and S3 Intermediate Badminton e's kinds on the next line. Agriculture prints S2 Legume and Oil Seed Growing's heading (2.2B) at the foot of its page, below its own competency and outcomes; it skips the letters c and l in S2 Beverage Production and o in Fruit Crop Production; it prints a stray "to" before Beverage Production i and only "(a, v)" after a stray comma for Domestic Animal Rearing g; it heads S3 Pasture "Management or Conservation" where the planner and its competency mean both; and it prints S3 Livestock Feed Making c and S4 Milk Products a as lists of parts, each part with its own kinds. | Maple tags an outcome with no usable kind by its verb, reads an unclosed or broken kind as printed and reads a (attitudes, which the syllabus groups with values as v/a) as v. It keeps the printed letters where one is skipped and keeps a repeated outcome once; where letters repeat it letters the outcomes on in printed order, and a lone unlettered outcome is lettered a; an unlettered outcome among lettered ones takes the letter they skip, and a stray fragment is dropped. A misnumbered topic keeps its place, and parts the syllabus names become subtopics. Where a heading's theme differs from the planner's, the planner's is kept. Where a syllabus gives a date two ways, Maple keeps the right one throughout (the 1966 crisis), and a line printed among the activities stays an activity. A heading that omits its theme or periods takes the planner's; an outcome that breaks off is completed with the one word it needs ("recognize them"), and one that names its kinds in its own words ("understanding, knowledge and skills") is tagged by them. A heading printed below its own competency and outcomes heads them; an outcome printed as parts with their own kinds stays one outcome, its parts listed and its kinds joined; a stray word is dropped, and an outcome whose kinds lose one after a stray comma is tagged by its verb as well (u for "understand"). Each file's header names what it changes. |
| NR9 | Lower Secondary syllabuses, periods and terms | A topic's heading can give other periods, or another term, than the class's programme planner. Physics: S2 Magnets and Magnetic Fields 8 (planner 10), S3 Refraction, Dispersion and Colour 16 (18), S4 Introduction to Current Electricity 18 (14), Electromagnetic Effects 12 (16), Electric Energy Distribution and Consumption 24 (28) and Atomic Models 16 (20), whose heading also says Term 1 where the planner says Term 2. History and Political Education's planner prints a year's total its topics do not add up to: S2 108 (the topics, which the headings repeat, add up to 106) and S4 114 (116). Its S4 Pan-Africanism runs from Term 1 into Term 2 (2.4 IGAD). Nutrition and Food Technology's S3 planner gives Stocks, Soups, Sauces and Gravy 1 period where its heading gives 14, the figure the planner's own total of 144 needs; its S4 planner lists Table Setting and Food Service (12) and Consolidation of Skills (20) as two topics, which the syllabus prints as one topic of 32 periods. Art and Design's S1 planner prints a total of 72 though its topics add up to 76, and five S3 headings differ from its planner: Pottery 12 (planner 14, named Pottery (slabbing)), Techniques in Fabric Decoration 12 (14), Study of the Human Figure 10 (12), Drawing from Landscape 12 (14, named Perspective) and Carving 14 (12). Arabic's planner runs each class's topics across the terms in blocks, and every topic heading prints 18 periods: in S1 and S2 the blocks agree, but in S3 they give 26, 26, 26 and 34 (112, though the planner prints 108) and in S4 26, 26, 26 and 18 (96, the planner's total, before the examination); S2 My Family, S3 Marketing a Product and S4 Travelling Abroad begin a term before their headings say. Physical Education's S4 planner splits Practical Assessment's 20 periods into Aesthetics 6, Athletics 6 and Games 8, which the syllabus prints as one topic. | Maple keeps the planner's periods and term, so each class's year adds up as the syllabus plans it; where the planner's own total disagrees with its topics, Maple keeps each topic's periods and the year is their sum. A topic that runs into the next term is placed in the term it begins. A planner misprint its own total contradicts is read from the heading, and where the planner splits a topic the syllabus prints as one, Maple keeps the printed topic with the planner's parts as its subtopics. Each file's header names the headings that differ. |
| NR10 | Lower Secondary syllabuses, the school's choice | Physical Education leaves part of the year to the school: S3 teaches two of six games in Term 1 (Basketball, Rugby, Hockey, Cricket, Badminton, Table Tennis), Aerobics or Swimming in Term 2 and two of the six at the intermediate level in Term 3, and S4 Aerobics or Swimming in Term 1 and again in Term 2. Agriculture leaves the school Root and Stem Tuber Growing or Legume and Oil Seed Growing in S2 Term 1, Pasture Management and Conservation or Hydroponics Farming in S3 Term 2 and Value Addition to Vegetables or to Fruits in S4 Term 3; within S2 Domestic Animal Rearing it rears one of poultry, fish, rabbits or goats, and within Perennial Crop Production it grows one of beverage crops, fruit or agroforestry, each printed with its own outcomes. Each option has the full periods of the planner's line it fills. | Each option is a topic of its own, kept with its group's name and how many of the group a school teaches (migration 00076); the options of a group are taught in the same term for the same periods, and a class's year counts each group once for each topic it picks. A topic whose subtopics the school picks one of marks them optional, and each optional subtopic's outcomes keep its own printed page. The learner's topic page and subject list, Curriculum review's Coverage view and a scheme of work's topic list say "School's choice" and name the options; Maple covers every option, and a new scheme of work leaves a group's topics out for its author to add the ones the school teaches. Projects draw only on topics every school teaches. Which option a school picked is not recorded yet. |
| NR11 | Advanced Assessment Framework, Tables 3–4 | The framework works the five performance levels out for items of five and six bases only: the score range divided by five, rounded to a whole interval (3.6 to 4), each level one interval from the minimum up. | Maple applies the same rule to any number of bases, and to a construct's combined bases: the interval is the range divided by five, rounded to the nearest whole; Elementary starts at the minimum, each level takes one interval and Exceptional takes the rest up to the maximum. This gives Tables 3 and 4 exactly. An item has two to eight bases, so every level can be reached. |
| NR12 | Advanced Secondary assessment guidelines, constructs | A guideline can name a construct two ways: Biology's third construct is "Analysis of animal systems and behaviours…" in its linkage table (p. 4) and "Organismal systems and homeostasis" in its paper structure (p. 38). A topic can also belong to two constructs (Biology's Coordination, Inheritance and Evolution, and Growth in Plants and Development in Insects). | Maple names each construct as the guideline's linkage table does and keeps the other name as a note. A topic keeps every construct the table gives it; each Activity of Integration on it assesses one of them, the one its outcomes belong to in the guideline's table of constructs. |
| NR13 | General Paper, 2025 syllabus | The file has almost no text layer (7,519 characters for 38 pages). | It is read with on-device OCR, as the nine files in section 2 were, before its import. |
| NR14 | Advanced Secondary assessment guidelines, number of constructs | Two guidelines print another number of constructs than the Assessment Framework's Table 1 counts: Agriculture prints four objectives and four constructs (its introduction and Table 1 say three), and Food and Nutrition three constructs, its third drawn from objectives 3 and 4 (Table 1 counts four). | Maple stores the constructs each guideline prints and keeps Table 1's count as printed; the guideline is the document that sets the subject's items. |
| NR15 | Advanced Secondary assessment guidelines, performance level descriptors; Assessment Framework, Table 6 | The guidelines describe each construct's five levels in different places: Biology, Chemistry, CRE, Clothing and Textile, Literature and Principal Mathematics in a table of descriptors, Agriculture, Economics, Food and Nutrition and Subsidiary ICT in their grading rubrics. Chemistry's table puts stoichiometry with kinetics (AO3) and electrochemistry with equilibria (AO4), where its linkage table groups them the other way; Clothing and Textile describes constructs 2 and 3 only, construct 3 twice (in general and for a sample item); Food and Nutrition describes nutritional disorders and meal management apart, both within its third construct. Table 6 prints its ranges to one decimal place, leaving gaps such as 4.5 to 4.6. | Maple writes each construct's five descriptors in its own words from the guideline's table or rubrics, with their pages, keyed by assessment objective; uses Clothing and Textile's general descriptors for construct 3 and shows construct 1's level without a descriptor; and joins Food and Nutrition's two into one. The average weight is rounded to one decimal place, half up, before Table 6 is read, so 3.33 is a C as p. 18 reads it, and 4.55 an A. |
| NR16 | Textbook Specification, pp. 3 and 6 | Content coverage asks for chapter text in size 12; page layout asks for size 11 in Cambria. | Maple's book PDFs set body text in Cambria 11 (the page layout rule, the more specific one), and the design and layout review checks a page reads at the reader's 100% zoom on a phone. |
| NR17 | Textbook Specification, scope | The specification and the prototypes are for the Lower Secondary Curriculum (S1–S4). No specification for Advanced Secondary or Primary books is held. | S1–S4 books follow it as NCDC's. S5–S6 and P4–P7 books follow the same structure as Maple's own rule and say so. |
| NR18 | Textbook Specification, evaluation scoring, pp. 10–11 | Learning time scores 10 if it is reflected and 0 if "greatly less than 70%", with nothing between; generic skills carries a stray "(greatly less than 70 %?)". | Maple scores time 10 when a chapter's share of the book's pages is at least 70% of its share of the year's periods, else 0, and generic skills 5 or 0. |

## 5. Phases

Each phase ships on its own, in order. When one is built, the next starts.

| Phase | What it does | Status |
|---|---|---|
| N1. Classes P4 to S6 | Nursery and P1–P3 leave the programme, the set-up, the classes a school can open, the public curriculum and the library's level buttons. Their rows stay, so earlier records keep their class (NR6). | Built |
| N2. Source library | Every held document becomes a source of its level with its kind (framework, syllabus, assessment framework, assessment guidelines, sample items, prototype, teacher's guide, guideline). The Advanced Secondary Curriculum 2025 becomes a draft version of its level with its subject constructs and papers (Table 1). P4 Mathematics joins the Primary sources. The Curriculum page lists what is held and what is awaited. | Built |
| N3. Lower Secondary syllabuses | CBC phase 2b. Import the twelve mainstream syllabuses held, S1–S4: topics with term and periods, competencies, learning outcomes, suggested activities and sample Activities of Integration, all official with their pages. Sciences first (Biology, Chemistry, Physics, General Science), then History and Political Education, ICT, Physical Education, Agriculture, Nutrition and Food Technology, Technology and Design, Art and Design, Arabic. Each subject ships on its own. | Built: all twelve, Biology, Chemistry, Physics, General Science, History and Political Education, ICT, Nutrition and Food Technology, Technology and Design, Art and Design, Arabic, Physical Education and Agriculture, with the topics a school chooses held as NR10 sets out |
| N4. Lower Secondary assessment | The 2022 sample items set the Activity of Integration item format (scenario, support material, task, scoring guide) for Maple's builder and its own items. The Project-Based Learning guidelines set the Project Work standards and assessment. | Built: N4a the score grid, N4b Project Work standards and N4c Maple's own items; all 368 Lower Secondary Activities of Integration carry a grid and all 96 projects a driving question and a presenting milestone (section 10) |
| N5. Advanced Secondary curriculum | Import the ten 2025 syllabuses held. Map topics to constructs. Bring in the Assessment Framework: an end-of-topic Activity of Integration scored by bases of assessment (4 to 1), performance levels, construct weights and the A–E subject grade with construct descriptors. Use the ten subject guidelines' grade descriptors and sample-item rubrics. School scores are never presented as UNEB results. | Built: planned in section 11; N5a built, all ten syllabuses imported (Biology, Chemistry, Agriculture, Food and Nutrition, Clothing and Textiles, Economics, CRE, Entrepreneurship Education, Geography and General Paper); N5b built, constructs stored, topics linked and both shown on the Curriculum page, the topic page, schemes of work and Coverage; N5c built, an S5–S6 Activity of Integration scored on bases of assessment for the construct it assesses in the builder, Marking and the learner's page; N5d built, each construct's level, weight and descriptor and the A–E subject grade on the learner's Progress page, the report card and the class's marks; N5e built, Maple's own 119 items on bases of assessment, one for every topic of all ten subjects; Entrepreneurship Education's, Geography's and General Paper's count towards no construct until their guidelines are held |
| N6. Textbooks and teacher's guides | From the Textbook Specification and the S1 prototypes: the structure Maple's own learner books and teacher guides follow (chapter opening, activities, Activity of Integration, glossary, teacher notes), checked in the content development queue (CBC 7b) and the library review (6c). Quality checks follow NCDC's illustration and layout process. | Planned in section 12: N6a the book plan, N6b chapter structure, N6c the staged review and N6d books in use; N6a built, a class's books and chapters under Curriculum review's Development with chapter tasks for either book; N6b built, a Maple book chapter submitted with its parts confirmed and teacher's guides kept from learners and parents; N6c built, a Maple book reviewed in four stages, each decided by someone other than its author and the stage before, with quality assurance's score out of 100; N6d built, a topic's approved chapter opens from the learner's topic and the subject library, and a scheme of work and lesson plan offer the chapter and its teacher's guide; N6 done |
| N7. Primary completed | P4 Mathematics (primary plan P6). Primary Activities of Integration and projects checked against the Lower Secondary item format from N4. P4 Kiswahili stays guidance until Maple offers the subject. | Planned in section 13: N7a P4 Mathematics in the format from the start, N7b P7 and P6's items and N7c P5 and P4's items brought to N4's format; N7a built, P4 Mathematics's 12 topics with their Activities of Integration on the score grid and two projects with driving questions; N7b built, the 185 Activities of Integration of P7 and P6 on the score grid and their 28 projects led by driving questions and ending in a presentation; N7c built, P5's 107 and P4's other 26 Activities of Integration on the score grid and their projects led by driving questions, with the format test reading every primary file. Built |
| N8. School life | Co-curricular time (2:55–4:30 pm) recorded and reported as the guideline sets out. Guidance and counselling integration for staff. | Planned in section 14: N8a a school's co-curricular programme and the record a patron keeps, N8b that record in the portfolio and term report, N8c a guidance and counselling guide for staff and a confidential counselling record; N8a built, the programme in Admin › Academics and on the timetable and each activity's members, attendance, term record, roster and field visit in Teach › Class spaces; N8b built, the record in the learner's portfolio, the parent's Academics page and the term report card, with the learners missing one shown in Report Cards; N8c built, the staff guide to guidance and counselling in Teach › Class spaces and a counselling record only its author reads, with counts and due follow-ups for school leaders in Admin › Academics. Built |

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

## 7. The integration specification and its screens

On 2026-12-07 Edwin sent a specification for the whole Uganda curriculum integration from P4 to S6, with four
screens, and asked for them to be built into the existing pages rather than as new ones. The specification restates
the rules above (one curriculum engine, traceable sources, official kept apart from Maple's own, primary as Maple's
CBC adaptation, no invented figures). Its parts map onto the phases already planned.

### How everything works together

The first screen is the architecture. Each part is a piece Maple already has:

| Part | Where it lives |
|---|---|
| Curriculum frameworks, syllabuses, textbook prototypes, assessment frameworks | The source library (N2), with the syllabus import (N3, N5) |
| Academic verification and quality assurance: source references, academic approval, versions | Curriculum review (CBC phase 3), the library review (6c), curriculum versions with their status |
| The curriculum engine: classes, subjects, topics, competencies, learning outcomes | The `curriculum_*` tables, imported through `cmd/curriculum-import` |
| Teacher workspace: schemes of work, lesson planning, content, assessment preparation, interventions | Schemes of work and lesson plans (6d), the content development queue (7b), the activity, project, practical and exercise builders (5a–5d), mastery and gaps (5d) |
| Learner workspace: Subject Library, books and notes, videos and exercises, projects and integration, assessment and feedback | The Subject Library's tabs and the topic workspace with its learning journey (below) |
| Assessment and learner evidence | Activities of Integration, Project Work and practicals with their rubrics, and exercise tries (5a–5d) |
| Learning gap analysis | The coverage matrix (7a), the Coverage Centre (below) and the exercise gaps teachers see (5d) |
| Improved learning outcomes | Learner progress and portfolio (7c): four measures kept apart, never added together |

### What this change builds

- **Coverage Centre.** It sits at the head of Curriculum review's Coverage view (`GET /api/v1/curriculum/coverage/`)
  and shows every class Maple teaches, Primary 4 to Senior 6:
  - its classes, topics, outcomes, and the share of outcomes taught, practised or assessed by a counted resource;
  - a bar for each class; a class without an approved curriculum says so rather than showing 0%;
  - the content development priorities, with real gap counts: class notes, video lessons, practice exercises (with
    past-paper questions), Activities of Integration, and practical and project resources.

  The totals are summed from each class's own coverage matrix, so the two never disagree. A class bar opens that
  class's subjects. A priority opens the content development queue.
- **The topic learning journey.** It is added to the topic workspace:
  - **Hero:** the class and subject, the topic's competency, and the share of the topic's planned learning
    activities handed in (7c's learning activities measure). The bar is hidden when nothing is planned.
  - **What you will learn:** the topic's outcomes.
  - **Seven steps:** Read, Watch, Practise, Explore (Activities of Integration), Start (practicals and projects),
    Assess (outcomes assessed and the topic's past paper questions) and Review (feedback and outcomes to practise
    further). Each counts what is really on the topic and what the learner has done, and opens the first thing
    still to do. A step with nothing on the topic yet says so and opens nothing.

  The topic page now lists the topic's own Activities of Integration, projects and practicals.
- **Foundation and applied questions.**
  - Migration 00074 gives every exercise question a style:
    - foundation (knowledge and skills, such as calculating 3/4 + 1/8);
    - applied: Maple's competency-based question, set in a real-life situation (a farmer selling part of a maize
      harvest) in which the learner calculates, interprets and applies.
  - An applied question must give its situation.
  - The question editor shows the exercise's balance and suggests the missing kind, without blocking.
  - Learners see an applied question's situation first, labelled as a real-life situation.
  - Questions written before this are foundation questions.

### The specification's other parts

| Theme | Phase |
|---|---|
| Sources, versions, official versus Maple's | N2, with rules 1–3 |
| Lower Secondary syllabuses and their topics, competencies and outcomes | N3 |
| Lower Secondary assessment: Activity of Integration items, Project Work | N4 |
| Advanced Secondary curriculum, constructs, bases of assessment, performance levels, grades | N5 |
| Learner books and teacher's guides built from the prototypes | N6 |
| Primary topics with Maple's CBC enhancements; competency-based primary assessment | The primary plan, N7 and the applied questions above |
| Co-curricular time, guidance and counselling | N8 |
| AI support | Only for teachers, school staff, counsellors and parents, reviewed before publishing. Learners never use AI. |

## 8. N2: what this change builds

- **Migration 00075** turns `curriculum_source_documents` into the source library:
  - each document has a kind (framework, syllabus, assessment framework, assessment guidelines, sample items,
    prototype, teacher's guide, learner's book, guideline), its level, its subject and Maple's note;
  - a source is verified (held and worked from), reference (held, but not the level's curriculum: NR1, NR5, NR6) or
    awaiting (not held, so it has no year or ISBN);
  - all 99 documents are entered with the year and ISBN they print, and the documents still awaited are listed
    against their level and subject: 74 verified, 31 reference and 57 awaiting;
  - Primary gains P4 Mathematics (2010), with the Kiswahili manual and the AEP Social Studies as reference, and
    Religious Education, Local Language and Creative Arts and Physical Education awaited;
  - the translation, terminology and illustration and layout guides serve every level.
- **Advanced Secondary Curriculum 2025** is a draft version of its level, with NCDC as the curriculum authority,
  UNEB as the examining body and the Assessment Framework (2026) as its source. A draft is never offered, so S5–S6
  keep today's topics until N5 imports the syllabuses.
- **Table 1** of the Assessment Framework (pp. 4–11) is stored in `curriculum_subject_assessments`: the constructs
  and papers of each of the 29 subjects, from General Paper (2 and 1) to Principal Mathematics (5 and 2) and
  Technical Drawing (4 and 3).
- **The programme** (`GET /api/v1/curriculum/programmes/{country}/`) gives each level its sources and its
  end-of-cycle assessment, and the track the sources that serve every level.
- **The Curriculum page**, below a level's framework:
  - **End-of-cycle assessment:** the version and its status (Draft, not yet offered), the source and its pages, and
    each subject's constructs and papers;
  - **Source documents:** one card per kind, listing what is held with its year and ISBN, what is kept for
    reference and why, and what is awaited; then the documents for every level.

### Checks

- Each level lists the documents it holds and awaits, by kind and subject, with the AEP syllabuses as reference
  (NR1) and the 2013 volumes as reference (NR5).
- P4 Mathematics is a verified Primary source with its year and ISBN.
- Advanced Secondary's assessment is the draft Curriculum 2025 with 29 subjects and the pages 4–11, and the level
  still offers no draft curriculum.

## 9. N3: what this change builds

N3 imports the Lower Secondary syllabuses one subject at a time, sciences first: Biology, Chemistry, Physics and General Science, then History and Political Education, ICT, Nutrition and Food Technology, Technology and Design, Art and Design, Arabic, Physical Education and Agriculture. Physical Education and Agriculture let the school pick some of their topics, which Maple holds as groups of the school's choice (NR10).

- **Biology S1–S4** (`api/internal/curriculum/syllabus/data/ug-lower-secondary/s1…s4/biology.yaml`), imported with
  `curriculum-import -set ug-lower-secondary` onto the official Framework 2019 version of Lower Secondary:
  - 32 topics (7, 7, 9 and 9), each with its theme as its strand, its term, its periods (108, 108, 144 and 134 a
    year, as the syllabus's planner sets them), its competency and its printed pages, traced to the verified source
    `ncdc-lsc-biology-2019`;
  - 167 learning outcomes, kept close to the syllabus's wording with their kinds (k, u, s, v, gs); the few the
    syllabus prints without a usable kind are tagged by Maple (NR8);
  - the suggested activities and the assessment strategy as Maple's short summaries of the syllabus's own;
  - an Activity of Integration for every topic and two Project Work tasks a class, all Maple's own, published as
    Maple activities whose outcomes come from the held syllabus. The syllabus prints no sample Activities of
    Integration, so none is imported as NCDC's.
- **The pages** are the existing ones: Curriculum review's Coverage view shows S1–S4 with their Biology topics,
  outcomes and Activities of Integration, and a learner's subject library and topic workspace list the topics
  before the catalogue's.
- **Chemistry S1–S4** (`…/s1…s4/chemistry.yaml`), imported the same way and traced to `ncdc-lsc-chemistry-2019`:
  - 26 topics (9, 5, 6 and 6) with their themes, terms, periods (108, 108, 144 and 128 a year) and printed pages;
  - 112 learning outcomes with their kinds, tagged by Maple where the syllabus prints none or a broken one (NR8);
  - an Activity of Integration for every topic that assesses every one of its outcomes, and two Project Work tasks a
    class, all Maple's own. The Chemistry syllabus prints no sample Activities of Integration either.
- **Physics S1–S4** (`…/s1…s4/physics.yaml`), imported the same way and traced to `ncdc-lsc-physics-2019`:
  - 31 topics (8, 8, 8 and 7) with their themes, terms, periods (108, 108, 144 and 136 a year, the planner's where a
    heading differs, NR9) and printed pages;
  - 138 learning outcomes with their kinds, values and attitudes read as v and the syllabus's lettering slips handled
    as NR8 sets out;
  - an Activity of Integration for every topic that assesses every one of its outcomes, and two Project Work tasks a
    class, all Maple's own. The Physics syllabus prints no sample Activities of Integration.
- **General Science S1–S4** (`…/s1…s4/general-science.yaml`), imported the same way and traced to
  `ncdc-lsc-general-science-2019`:
  - 41 topics (10, 13, 9 and 9) with their themes, terms, periods (216, 216, 216 and 204 a year; every heading agrees
    with the planner) and printed pages;
  - 389 learning outcomes with their kinds, lettered on through each topic's parts (NR8), and S1 Measurements and
    Density's two named parts kept as subtopics;
  - an Activity of Integration for every topic and two Project Work tasks a class, all Maple's own. Where a topic has
    more outcomes than a rubric's 12 criteria (S1 Air, Burning and Rusting; S2 Our Body Systems I and Forces; S3 Our
    Body Systems II; S4 Industrial Processes, Sound Waves and Basic Electricity), the class's projects assess the
    rest, so every General Science outcome is assessed.
- **History and Political Education S1–S4** (`…/s1…s4/history-and-political-education.yaml`), imported the same way
  and traced to `ncdc-lsc-hpe-2019` (the June 2023 reissue, NR4):
  - 33 topics (9, 8, 9 and 7) with their themes, terms, periods (108, 106, 144 and 116 a year, each topic's own
    periods where the planner's totals disagree, NR9) and printed pages;
  - 193 learning outcomes with their kinds, tagged by Maple by their verb where the syllabus prints none (NR8), and
    the sub-topics the syllabus names in five topics kept as subtopics, lettered on through each topic;
  - an Activity of Integration for every topic and two Project Work tasks a class, all Maple's own. S4 Pan-Africanism
    has 19 outcomes; its Activity of Integration assesses 12 and the class's model African summit the rest, so every
    History and Political Education outcome is assessed.
- **Information and Communication Technology S1–S4** (`…/s1…s4/information-and-communication-technology.yaml`),
  imported the same way and traced to `ncdc-lsc-ict-2019`. ICT is optional from S1 to S4:
  - 16 topics (4 a class; the syllabus numbers them 1 to 16 across the four years) with their themes, terms, periods
    (72, 72, 144 and 136 a year; every heading agrees with the planner) and printed pages;
  - 41 learning outcomes, every one printed with its kinds;
  - an Activity of Integration for every topic that assesses every one of its outcomes, and two Project Work tasks a
    class, all Maple's own.
- **Nutrition and Food Technology S1–S4** (`…/s1…s4/nutrition-and-food-technology.yaml`), imported the same way and
  traced to `ncdc-lsc-nft-2019`. Nutrition and Food Technology is an elective subject from S1 to S4:
  - 26 topics (7, 7, 7 and 5; the syllabus numbers them 1 to 26 across the four years) with their themes, terms,
    periods (72, 72, 144 and 128 a year, the S3 planner's misprint read from its heading and S4 Table Setting and Food
    Service kept as one topic with the planner's two parts as subtopics, NR9) and printed pages;
  - 121 learning outcomes with their kinds, tagged by Maple where the syllabus prints none or a broken one and its
    lettering slips handled as NR8 sets out;
  - an Activity of Integration for every topic that assesses every one of its outcomes, and two Project Work tasks a
    class, all Maple's own, most of them the processing enterprises and catering the syllabus asks for.
- **Technology and Design S1–S4** (`…/s1…s4/technology-and-design.yaml`), imported the same way and traced to
  `ncdc-lsc-td-2019`:
  - 32 topics (9, 7, 10 and 6; the syllabus numbers them 1 to 32 across the four years) with their themes, terms,
    periods (72, 72, 144 and 136 a year; every heading agrees with the planner) and printed pages;
  - 82 learning outcomes with their kinds, tagged by Maple where the syllabus prints none or a broken one (NR8);
  - an Activity of Integration for every topic that assesses every one of its outcomes, and two Project Work tasks a
    class, all Maple's own.
- **Art and Design S1–S4** (`…/s1…s4/art-and-design.yaml`), imported the same way and traced to
  `ncdc-lsc-art-design-2019`:
  - 44 topics (11, 9, 12 and 12; the syllabus numbers them by class, 1.1 to 4.12) with their themes, terms, periods
    (76, 72, 144 and 144 a year: S1 the sum of its topics where the planner prints 72, and S3 the planner's where five
    headings differ, NR9) and printed pages;
  - 112 learning outcomes with their kinds, tagged by Maple where the syllabus prints none or a broken one and its
    lettering slips handled as NR8 sets out;
  - an Activity of Integration for every topic that assesses every one of its outcomes, and two Project Work tasks a
    class, all Maple's own, among them a craft exhibition, an art market day, a brand for a local business, a textile
    enterprise and the S4 exhibition and portfolio.
- **Arabic S1–S4** (`…/s1…s4/arabic.yaml`), imported the same way and traced to `ncdc-lsc-arabic-2019`. Arabic is an
  elective, two periods a week in S1–S2 and three in S3–S4:
  - 16 topics (4 a class, numbered by class, 1.1 to 4.4) with their themes, terms and periods as the planner's blocks
    give them (72, 72, 112 and 96 a year, NR9) and printed pages;
  - 99 learning outcomes with their kinds, tagged by Maple where the syllabus prints none or a broken one (NR8);
  - an Activity of Integration for every topic, and two Project Work tasks a class, all Maple's own; S4 Transport has
    13 outcomes, one more than a rubric holds, so the class's transport guide project assesses its numbers outcome.
- **The school's choice** (NR10, migration 00076): a syllabus file may name groups of topics a school chooses among
  and how many it picks, and mark a topic's subtopics optional. The import keeps both on the topics and subtopics,
  and the learner's topic page and subject list, the Coverage view and a scheme of work's topic list say "School's
  choice" with the options; a new scheme of work leaves a group's topics out for its author to add.
- **Physical Education S1–S4** (`…/s1…s4/physical-education.yaml`), imported the same way and traced to
  `ncdc-lsc-pe-2019`. Physical Education is compulsory in S1–S2, two periods a week, and an elective in S3–S4, four:
  - 48 topics (10, 9, 20 and 9, numbered by class with the syllabus's misprinted numbers noted, NR8) with their
    themes, terms, periods (72, 72, 144 and 116 a year, each group of the school's choice counted once for each
    topic it picks) and printed pages; S3's three groups (two of six games in Terms 1 and 3, Aerobics or Swimming in
    Term 2) and S4's two (Aerobics or Swimming in Terms 1 and 2) are held as NR10 sets out, and S4 Practical
    Assessment keeps its three parts as subtopics (NR9);
  - 228 learning outcomes with their kinds, tagged by Maple where the syllabus prints none (NR8);
  - an Activity of Integration for every topic that assesses every one of its outcomes, and two Project Work tasks a
    class, all Maple's own, drawn in S3 and S4 only from the topics every school teaches.
- **Agriculture S1–S4** (`…/s1…s4/agriculture.yaml`), imported the same way and traced to
  `ncdc-lsc-agriculture-2019`. Agriculture is an elective in S1–S4, two periods a week in S1–S2 and four in S3–S4:
  - 23 topics (4, 5, 6 and 8, numbered by class) with their themes, terms, periods (72, 72, 144 and 144 a year, each
    group of the school's choice counted once) and printed pages (the PDF page less one); S2's Term 1 crop, S3's
    Term 2 crop production and S4's Term 3 value addition are groups of the school's choice, and S2 Domestic Animal
    Rearing and Perennial Crop Production hold their animals and crops as optional subtopics (NR10);
  - 209 learning outcomes with their kinds (NR8), 68 of them in S2's optional subtopics;
  - an Activity of Integration for every topic and two Project Work tasks a class, all Maple's own, drawn only from
    the topics every school teaches. Perennial Crop Production's activity and S2's two projects give each option
    its own criteria, and the teacher assesses those of the option the school chose.

### Checks

- Every Biology, Chemistry, Physics, General Science, History and Political Education, ICT, Nutrition and Food Technology, Technology and Design, Art and Design, Arabic, Physical Education and Agriculture topic is on the official Lower Secondary version, traced to its own syllabus with its
  pages, and every outcome has at least one kind.
- Each class keeps the syllabus's term plan: the topics in each term and the year's periods, each group of the
  school's choice counted once for each topic it picks (NR10).
- Every Activity of Integration and project is published, Maple's, and assesses outcomes from the held syllabus.
- An Activity of Integration may assess some of a topic's outcomes, not all of them. Chemistry, Physics, General Science, History and Political Education, ICT, Nutrition and Food Technology, Technology and Design, Art and Design, Arabic and Physical Education have no such gap: a project assesses what an Activity of Integration cannot hold. The
  Coverage view shows Biology's as gaps: lymph (S2), secondary growth, puberty coping and ageing (S3), and gametes, baby care, birth control,
  reproductive issues and living with HIV (S4). Agriculture's are in S2's optional subtopics: an activity holds 12
  criteria, so Domestic Animal Rearing's activity assesses its 11 shared outcomes and Perennial Crop Production's
  four of each crop's, and the class projects two of each animal's and each crop's; S3 Cattle Production's last
  three are assessed by the dairy unit project.

## 10. N4: what this change builds

N4 brings the Lower Secondary assessment documents into the builders teachers already use. It comes in three parts,
each shipped on its own: N4a scores an Activity of Integration as the 2022 sample items do, N4b holds Project Work
to the Project-Based Learning standards, and N4c brings Maple's own Lower Secondary items up to both.

### What the documents set

- **The 2022 sample items** (S1–S2, eleven subjects; for example Physics pp. 4–5, Geography pp. 11–20). Each paper has
  short-response items, scored 4 to 1 against what each score needs, and extended items set in a situation. An
  extended item gives the situation, any support material and the task with the output expected, and lists the
  learning outcomes it assesses with their kinds. Its output is scored on a grid of four: **relevance, accuracy and
  coherence, 0 to 3 each, and excellence, 0 or 1**, ten in all, with what each score looks like for that item. The
  general guidance asks teachers to mark positively, to place a response at the bottom, middle or top of a score by
  how fully it meets it, and not to penalise a learner twice for one slip in a calculation. Teachers benchmark on the
  samples rather than copy them.
- **The Guidelines on Project-Based Learning (2024)** set seven standards (pp. 7–9): a driving question, sustained
  inquiry, authenticity, the learner's voice and choice, reflection, critique and revision, and a public product.
  They give an eight-week timeline of seven stages, weeks 3 and 4 being one, from launching the question to presenting
  and reflecting (pp. 12–14), ask for a portfolio documenting each stage (p. 15), and assess process and product
  together with a rubric of five criteria, research and information gathering, planning and critical thinking, the
  written plan or report, the product and the presentation, each at four levels (pp. 19–20).

This confirms the Lower Secondary scale (section 3): the documents score an item; they set no other level for a
learner. Maple keeps its three formative levels for each learning outcome, which are what competency evidence
records, and adds the score where the documents use one. A score is never shown as a UNEB result.

### N4a: the Activity of Integration item format

Maple's activity builder already holds the item's parts: the situation, the information learners need (the support
material), the steps, the output, the minutes and the outcomes assessed. N4a adds the score:

- **The score grid.** A teacher can score an Activity of Integration's output on NCDC's grid as well as by Maple's
  levels. The grid belongs to the activity's rubric (migration 00077) and says, in the teacher's words for this task,
  what scores 3, 2 and 1 for relevance, accuracy and coherence and what earns the excellence point. The builder's
  rubric card turns it on and starts it from Maple's general wording, which the teacher adapts. Only an Activity of
  Integration has a grid.
- **Marking.** When the activity has a grid, Marking asks for the four scores beside each criterion's level, shows
  the total out of 10 and the guidance in Maple's words (positive marking, the place within a score, one penalty for
  one slip). An assessed piece of work needs all four; returned work may carry them or not.
- **The learner.** The activity page shows the grid with the rubric before the learner starts, and the feedback
  shows the four scores and the total beside the levels. The levels stay the competency evidence; the score does not
  change it, and the rubric's note says that neither the levels nor the score is a national grade.

### N4b: Project Work standards

- **The driving question.** A project brief gains its driving question (migration 00078, up to 300 characters),
  written on the builder's problem card and shown first on the learner's project page. It is optional: a project
  without one still publishes.
- **The standards panel.** The project builder's Project Work standards card shows the seven standards, how many the
  brief meets, and for each either what meets it or what to add: a driving question; sustained inquiry (at least
  three milestones before the final report); authenticity (the problem statement, a real situation); voice and choice
  (a proposal the team writes); reflection (a reflection question); critique and revision (always met, as the teacher
  reviews every milestone and may return it for more work); a public product (a milestone asking for presentation
  notes). It advises and never blocks.
- **Starting points.** While a brief has no milestones the card offers milestones from the timeline's seven stages,
  and while the rubric is blank it offers the five criteria, each worded at Maple's three formative levels and linked
  to no outcome until the teacher links one. Both are in Maple's words and edited freely.

### N4c: Maple's own items

- Each of Maple's Lower Secondary Activities of Integration gains a score grid in its own words, and each project its
  driving question and a presenting milestone where it lacks one. The syllabus files carry them and the import
  checks them.
- A topic's `integration` takes a `grid` (`relevance`, `accuracy` and `coherence`, each with `three`, `two` and
  `one`, and `excellence`), and a project takes a `driving_question`. The import passes both to the activity it writes
  and checks them with the activity rules, so a half-written grid or a driving question over 300 characters stops
  the file. The subjects then gain them one at a time, as N3 brought them in, and a test holds each finished subject
  to it: every Activity of Integration has its grid and every project its driving question and a milestone where the
  learner presents. All twelve subjects are done: 368 Activities of Integration with grids and 96 projects with
  driving questions. Three projects gained a milestone where the learner presents: S1 Biology's yoghurt project,
  S4 Biology's recycling plan and S3 Arabic's shop day. The test now reads every Lower Secondary file, so a subject
  added later must follow the format from the start.
- Primary's activities and projects are checked against the same format in N7.

### Checks

- An activity with a grid needs all ten descriptions; a project or practical has none.
- Assessing work with a grid needs relevance, accuracy and coherence from 0 to 3 and excellence 0 or 1; work without
  a grid takes no scores.
- The total is the sum, out of 10, and is shown beside Maple's levels, never in place of them.
- A driving question longer than 300 characters is refused; none at all is allowed, and the standards panel says so.

## 11. N5: what this change builds

N5 brings the Advanced Secondary Curriculum (2025) into the catalogue and its assessment into the builders, Marking
and the progress pages teachers, learners and parents already use. It comes in five parts, each shipped on its own:
N5a imports the ten syllabuses held, N5b their assessment constructs, N5c scores an S5–S6 Activity of Integration by
bases of assessment, N5d gives the construct levels and the subject grade, and N5e writes Maple's own S5–S6 items.

### What the documents set

- **The ten 2025 syllabuses** (Agriculture, Biology, Chemistry, Clothing and Textiles, CRE, Economics,
  Entrepreneurship Education, Food and Nutrition, Geography, General Paper) follow the Lower Secondary layout: a
  programme planner across S5 and S6 by term (topics numbered on through both years, their subtopics and periods),
  then each topic's competency and learning outcomes tagged k, u, s, gs and v/a, with suggested learning activities
  and a sample assessment strategy (Biology pp. 8–10). They print no sample Activities of Integration. Their opening
  pages list the generic skills, cross-cutting issues and values every Advanced Secondary subject develops (Biology
  pp. 3–4) and encourage projects (p. 5), which the framework does not assess.
- **The Assessment Framework (2026)** sets an Activity of Integration at the end of every topic, scenario-based and
  drawing on earlier topics, replacing school tests; its scores are reported to parents and never count towards
  UNEB grading (p. 3). It scores an item on an analytic rubric whose bases of assessment score 4 to 1 (Table 2,
  pp. 12–14: interpreting the task; generating ideas, connecting them and presenting them coherently; making an
  informed judgement), turns the score into one of five performance levels (Tables 3–4, NR2, NR3, NR11), combines a
  construct's items by their bases (p. 16), gives each level a weight from 5 to 1 (Table 5) and the subject a grade
  A–E from the average weight (Table 6, p. 18), with a descriptor for each construct beside it.
- **The ten subject guidelines (2026)** held (Agriculture, Biology, Chemistry, Clothing and Textile, CRE, Economics,
  Food and Nutrition, ICT, Literature, Principal Mathematics) give each subject's assessment objectives, the topics
  each construct draws on (their section 1.2), a table of constructs with outcomes and indicators of mastery, the
  papers, sample items with rubrics customised from Table 2, and descriptors of each performance level per construct.
  Entrepreneurship Education, Geography and General Paper have syllabuses but no guidelines; Literature, Principal
  Mathematics and Subsidiary ICT have guidelines but no syllabuses.

### N5a: the syllabuses

- **Curriculum 2025 becomes the active Advanced Secondary curriculum** with its first subject. It gains its
  framework elements (generic skills, cross-cutting issues and values, from the syllabuses' opening pages).
  Subjects whose syllabus is not held have no S5–S6 topics, as today, and the Curriculum page lists them as
  awaited.
- **A syllabus set `ug-advanced-secondary`**, read by the existing import: `s5/<subject>.yaml` and
  `s6/<subject>.yaml`, each topic keeping the planner's number, term and periods, its subtopics and its outcomes
  with their pages, as N3 did (NR8 and NR9 apply). Files carry no Activity of Integration yet (N5e).
- **Order:** the seven subjects with guidelines first (Biology, Chemistry, Agriculture, Food and Nutrition, Clothing
  and Textiles, Economics, CRE), then Entrepreneurship Education, Geography and General Paper (NR13). One subject per
  commit.
- **Built so far:** Biology, with Curriculum 2025 made active and its framework elements taken from the Biology
  syllabus (pp. 3–4), Chemistry (S5 seven topics, 324 periods; S6 six, 288), Agriculture (S5 six topics, S6 five, 225
  periods each, its S6 topics numbered from 1 again), Food and Nutrition (eight topics a year, 288 periods each),
  Clothing and Textiles (S5 five topics, S6 four, 288 periods each), Economics (S5 five topics, S6 six, 288 periods
  each; the syllabus names no subtopics, so its outcomes stand under their topics), CRE (S5 seven topics, S6 ten, 288
  periods each from the durations printed at each topic's head, since the planner prints periods only for subtopics),
  Entrepreneurship Education (seven topics a year, 288 periods each, no subtopics), Geography (S5 eight topics, 282
  periods; S6 six, 264, its Term 3 cut short by the examinations) and General Paper (read with on-device OCR, NR13; S5
  four topics, 105 periods at three a week; S6 the Individual Project, 90, numbered as the detailed syllabus numbers
  its five topics, since the planner leaves Data Collection and Analysis unnumbered). The Curriculum page names that
  syllabus beside each element section's pages, since the pages are not the Assessment Framework's; Primary's sections
  likewise name the Lower Secondary Curriculum Framework.

### N5b: assessment constructs

- **Constructs** are stored for each subject whose guideline is held (ten subjects): the number, the name (NR12),
  the description, the assessment objective and the guideline's pages, as many as Table 1 counts for the subject.
  Each imported topic is linked to the constructs the guideline's section 1.2 gives it.
- **Where they show:** the Curriculum page's end-of-cycle assessment names each subject's constructs and their
  topics; the learner's topic page, a scheme of work's topic list and Curriculum review's Coverage view name a topic's
  construct. Entrepreneurship Education, Geography and General Paper show their construct count from Table 1 and
  "Constructs awaiting the subject's assessment guidelines".
- **Built so far:** the 38 constructs of the ten guidelines held (migration 00080), each with its objective, other
  name where the guideline gives one (Biology's third, Food and Nutrition's first) and pages, Agriculture's four and
  Food and Nutrition's three as their guidelines print them (NR14); each topic of the seven imported subjects with a
  guideline names its constructs in its syllabus file, and the import links them. They are shown: the Curriculum
  page's end-of-cycle assessment marks each subject "Guidelines held" or "Awaiting guidelines" and lists, one subject
  at a time, each construct with its other name, description and topics by class, noting where a guideline's count
  differs from Table 1's; Coverage and a scheme of work name a topic's constructs, or the subject's count awaiting its
  guidelines; the learner's topic page names the constructs a topic counts towards and leaves out those awaited.

### N5c: the S5–S6 Activity of Integration

- **The bases grid.** An S5–S6 Activity of Integration is scored on bases of assessment instead of the Lower
  Secondary grid: two to eight bases, each saying in the teacher's words what scores 4, 3, 2 and 1 for this task.
  The builder's rubric card starts it from Table 2's five bases in Maple's words, and the activity names the
  construct it assesses (one of its topic's, NR12).
- **Marking** asks for each basis's score, shows the total between its minimum (the number of bases) and maximum
  (four times that) and the performance level (NR11).
- **The learner** sees the bases before starting and the scores, total and level in the feedback. The rubric's note
  says the score is a school Activity of Integration, reported to parents, and does not count towards UNEB.
- **Built so far:** migration 00081 keeps a rubric's bases (two to eight, never beside the Lower Secondary grid), the
  construct an activity assesses and an assessment's basis scores (each 1 to 4). The API scores an Activity of
  Integration on bases only where its class's curriculum assesses the subject by constructs, refuses the grid there,
  needs the bases to publish one and, once its topics are linked to constructs, one of their constructs; a project or
  practical takes neither. Marking needs a score for every basis to mark work assessed (all or none to return it), and
  the attempt reads the total between the number of bases and four times it with its performance level, the range
  split into five intervals of three-fifths of a basis count rounded, Exceptional taking the rest (NR11). The
  programme endpoint gives each construct its id. The builder's rubric card shows, for an Advanced Secondary subject,
  the construct its chosen topics count towards and Maple's wording of Table 2's five bases to adapt, add to or
  remove; Marking scores each basis from its own words with the running total and level; the learner's activity page
  shows the construct and bases before they start, and their scores, total and level in the feedback, each with the
  note that the score is the school's, reported to parents, and does not count towards UNEB.

### N5d: construct levels and the subject grade

- For each construct, the learner's assessed S5–S6 Activities of Integration are combined: their scores added and
  their bases counted, giving the construct's performance level and weight (Table 5). Once every construct has one,
  the subject's average weight gives the grade A–E (Table 6). Each construct shows its level's descriptor, written in
  Maple's words from the guideline's descriptors with their pages.
- They appear on the existing learner progress page, the parent's report and the teacher's class progress, always
  labelled as the school's record from Activities of Integration, never as a UNEB result or prediction.
- **Built so far:** migration 00082 keeps what each level of a construct describes, in Maple's words from the ten
  guidelines with their pages (185 descriptors: 37 constructs, Clothing and Textile's first having none, NR15). A
  learner's construct record adds, for each construct, the scores and bases of their Activities of Integration whose
  latest assessment marked them assessed, across S5 and S6, and reads the total as a performance level (NR11) with its
  weight and descriptor; once every construct has one, the average weight to one decimal place gives the grade A–E
  (Table 6, NR15). The learner's subject progress carries the record, a report card carries it for each Advanced
  Secondary subject, and the class's teacher and school leaders read every learner's from the class. The Progress
  page's subject shows it under Activities of Integration, the report card the family reads shows it for each such
  subject, and the class's term marks list each learner's construct levels and grade, each with the note that it is
  the school's record from its Activities of Integration, reported to parents, and not a UNEB result or prediction.

### N5e: Maple's own S5–S6 items

- Each imported topic gains an Activity of Integration in Maple's words on the bases grid, following the guidelines'
  sample items: a real situation with any data the learner needs, tasks that bring the topic together with earlier
  ones, and four to six bases. One subject per commit, and a test holds every Advanced Secondary file to the format,
  as N4c's does.
- **Built so far:** a topic's `integration` in an Advanced Secondary file takes `bases` (each a `name` with what scores
  `four`, `three`, `two` and `one`) and the `construct` it assesses. The import passes both to the activity it
  writes, and a file is refused if an S5–S6 item has fewer than four or more than six bases, a half-written basis, a
  Lower Secondary grid, or a construct other than one of its topic's; a Primary or Lower Secondary item takes neither.
  Each item uses Maple's five bases (interpreting the task, generating ideas, connecting ideas, presenting ideas
  coherently and making an informed judgement), written for its own task, as the Biology guideline's sample rubrics
  do. Biology is done: nine items, one per topic, each a Ugandan situation with the data the learner needs and tasks
  that bring the topic together. Chemistry is done: thirteen items after the Chemistry guideline's sample items, such
  as a fertiliser label checked by mole calculations, a hard borehole's equilibria and plating a Katwe workshop's
  grills, with the expected results of any calculation in the teacher's notes. Agriculture is done: eleven items after
  the Agriculture guideline's sample items, such as choosing a dairy heifer at Lira market, budgeting a broiler unit,
  maize turned away for aflatoxin and Kabale potato prices read by the cobweb theorem. Food and Nutrition is done:
  sixteen items after its guideline's sample items, such as a Gulu women's catering unit, a Kasese family's diet, a
  Mbale squash's additives, an Arua mango glut and a Moroto household's food security. Clothing and Textile is done:
  nine items after its guideline's sample items, such as identifying shirt fabrics by burning tests, decorated runners
  for Kabale's tourists, a ceremony outfit drafted for a customer who uses a wheelchair and a school textile museum,
  most with a sample made in the workroom. Economics is done: eleven items after its guideline's sample items, each a
  Ugandan client with figures for the task, such as a Kamuli youth group's production possibilities, Kayunga
  pineapple prices under a levy and a minimum price, a Hoima mill's shut-down price, a briefing on national income for
  Mbale city council, a Kyenjojo tea estate's pickers and a Busia trader's exchange rate, with the expected results in
  the teacher's notes and tax rates given for the task rather than as the law. Christian Religious Education is done:
  seventeen items after its guideline's sample items, each a Ugandan situation answered from scripture with the African
  traditional and contemporary perspectives the topic calls for, such as a wetland drained in a Kasese parish, false
  scales in a Mbale market, a lost gospel shared on WhatsApp, healing sold at a Jinja crusade, bride wealth for a
  Mbarara couple, mob justice in Wakiso and welcome at a refugee settlement school. Entrepreneurship Education is done:
  fourteen items in the Assessment Framework's item format, its own guideline being awaited, so they count towards no
  construct until it is held, such as a soap business weighed against a supermarket job in Masaka, a Lira egg farm's
  business plan, peanut butter made and labelled by a Soroti school club, an under-insured shop's claim in Mbarara,
  a Kasese shop's year-end accounts and a Fort Portal salon's taxes, with the expected results in the teacher's
  notes; the import test accepts an item with no construct only on a topic that has none. Geography is done the same
  way, its guideline also awaited: fourteen items, each a Ugandan place with field work or the figures the learner
  needs, such as earth tremors in Fort Portal, a Nakaseke parish moving to commercial maize, a soil catena on the
  school's hillside, a fast-growing Hoima town, River Mpanga's discharge, a Masindi school's cooking fuel, a week at
  an Entebbe weather station, landslide risk on Mount Elgon, the food gap in Kotido and a shrinking wetland near
  Mbarara, with the expected results in the teacher's notes. General Paper is done the same way, its guideline also
  awaited: five items, a road safety campaign for Arua's boda boda riders, the language of Lira's lower primary
  classes, an Extended Essay planned on idle school leavers at a Wakiso trading centre, a survey of how learners reach
  a Mukono school, and the S6 individual project defended before a panel at a Kabale research day. N5e is built: all
  119 S5–S6 topics have Maple's own item. A test holds every subject's files to the format, and the import test
  checks each subject's items are published on bases for a construct of their topic, or for none while its
  guideline is awaited.

### Checks

- Every imported topic has its term, periods and outcomes with pages, and each class's year adds up as its planner
  does.
- A subject's constructs match Table 1's count, except where its guideline prints another (NR14), and every topic of a subject with a guideline belongs to at least
  one of them.
- A bases grid needs two to eight bases with all four descriptions; marking needs every basis scored 1 to 4.
- The levels for five and six bases reproduce Tables 3 and 4; the grade for weights 3, 2 and 5 is C (p. 18).
- No screen shows a school score, level or grade as a UNEB result.

## 12. N6: what this change builds

N6 sets how Maple's own learner's books and teacher's guides are planned, written, checked and used, from NCDC's
Textbook Specification, the S1 prototypes and teacher's guides, and NCDC's Material Development Process. Maple writes
its own books (rule 3): the prototypes show the structure and never become a resource. Nothing here generates book
content; teachers and Maple's writers write it, and reviewers approve it. It comes in four parts, each shipped on its
own: N6a plans each book from the curriculum, N6b sets a chapter's parts for the learner's book and the teacher's
guide, N6c reviews a book in NCDC's stages, and N6d puts approved books to work on the pages that already use the
library.

### What the documents set

- **The learner's book** (Specification pp. 3–7): one book per class and subject, its chapters the syllabus's topics
  in the programme planner's order, headings from the subtopics, and each chapter's length and time in line with its
  periods. A chapter opens with its key words, competency and learning outcomes, then an introduction that makes the
  learner think about the chapter (a question, statement, picture or short activity, pp. 24 and 34). Activities run
  through the text rather than after it, from individual to group work, on stimulus material (cases, pictures,
  tables, stories, research) and for learners of every ability; exercises learners can mark themselves; at least one
  Activity of Integration as the chapter's last activity, on a problem situation that uses what the chapter taught;
  and a summary tied to the opening outcomes. The book ends with a glossary of no more than three pages, an index,
  references and any appendices (p. 6), and opens with a cover, title page, contents, preface, acknowledgements,
  blurb, class and purpose (pp. 6–7). Language is plain British English for learners of average ability across the
  country; examples, names, pictures and statistics are Ugandan and original (p. 4).
- **Pictures and sensitivity** (pp. 5–6, 24): full colour, relevant, captioned and numbered, Ugandan, gender
  sensitive and inclusive, each one something the learner is asked to work with; cultures, religions and minorities
  treated fairly; decent dress, no pictures that point towards alcohol; women and men shown as equals at work and at
  home.
- **Assessment in the book** (p. 5): checks during and at the end of each chapter, self-assessment, questions at the
  levels of knowledge, comprehension and application, practical work, projects and tasks at home or in the local
  area, ending on the Activity of Integration.
- **The teacher's guide** (pp. 7–8, 14): for each chapter, a background on what it is about and why it matters at
  this class, the learning outcomes as the syllabus prints them, points to prepare before the lesson, the new terms
  (for learners to explain in their own words), methods, materials, time, the procedure step by step in the learner's
  book's order, how to assess (mainly formative), follow-up work and references; with help for large classes and for
  high and low achievers, and the answers to the learner's book's exercises.
- **Extents** (Appendix A, pp. 15–20): the specification sizes each book in pages from the planner's learning time,
  for example 192 pages for S1 Biology, Chemistry, Physics, Agriculture and General Science, and 224 for every
  Geography book.
- **Evaluation** (pp. 9–13): a specimen chapter is scored out of 100, 40 for conformity to the syllabus (every
  outcome present, time and sequence, organisation, generic skills, values) and 60 for content and presentation
  (design, illustration, accuracy, language, gender balance, practice material, self-marked exercises, problem
  solving, revision, assessment, preparation for examinations).
- **The prototypes** (S1 Agriculture, Biology, CRE, Geography, General Science, Nutrition and Food Technology,
  Technology and Design) follow this pattern: *Key Words* and *By the end of this chapter, you should be able to*
  beside each other on the chapter's first page, an *Introduction*, numbered activities (*Activity 1.1*, *1.2*, …)
  and exercises, then *Activity of Integration* and *Chapter Summary* (Biology S1 pp. 1–10). The Biology teacher's
  guide opens each chapter with a *Chapter Overview*.
- **NCDC's Material Development Process** (one page) takes a material through four levels, each ending in a
  validation that can send the draft back: content development (a specialist's zero draft, the subject panel, a
  first draft, the head of department); low-level quality assurance (a deputy director, quality assurance, a second
  draft); high-level quality assurance (top management and the governance council committee, a third draft, quality
  assurance again); and design and layout (illustration, design and layout with the specialist, validated, then
  camera ready). Each level is checked by someone other than the writer and the level before.

### What Maple has

- The library already keeps books (`textbook`) and teacher's guides (`teacher_guide`), places an item on a class,
  subject, topic and outcomes, and reviews it once before it is labelled approved (CBC 6c). Phase 3's alignment
  review can map a chapter of a book to a topic (`part_kind` *chapter*).
- The coverage matrix (CBC 7a) counts *books* on a topic, and the content development queue (CBC 7b) turns a missing
  one into a task for a qualified teacher, tracked through 6c's review to publication.
- The reader opens a PDF book with its contents, notes and highlights (library-reader.md); schemes of work and lesson
  plans (CBC 6d) link library items to a topic's lessons.
- Gaps: a teacher's guide is shown to learners like any other item, although it carries the answers; a book is
  reviewed in one step with the same checks as a worksheet; and nothing says what a chapter must hold.

### N6a: the book plan

1. **A plan per class and subject**, worked out from the catalogue when asked, as 7a's matrix is: the learner's book
   and the teacher's guide, their chapters the class's official topics in planner order (term, periods, competency,
   outcomes and subtopics as headings), and each chapter's share of the book from its share of the year's periods.
   The book's length starts from Appendix A's extent for that class and subject where one is printed, else 160 pages,
   and can be changed by a platform admin; Primary and Advanced Secondary plans say they follow Maple's rule (NR17).
2. **Where each chapter stands**, from what the library holds: *Not started*, *Assigned* (a 7b task), *In review*
   (the stage, N6c), *Changes requested*, *Approved*. A whole book placed on the class and subject counts for the
   chapters its alignment review maps.
3. **On the page that holds the work.** *Maple Command › Curriculum review › Development* gains *Books* beside the
   gaps and tasks: a class's subjects, each with its learner's book and teacher's guide, their chapters, pages,
   periods and status, and *Assign* on a chapter not started.
4. **A task for a chapter.** 7b's task for a topic's *books* gains which book it is for (the learner's book or the
   teacher's guide), and its brief carries the chapter's plan: topic, competency, outcomes, subtopics, periods and the
   parts N6b requires. Only one open task waits on a chapter of a book.
5. **Checks:** the plan's chapters are the class's topics in planner order; shares add up to the book; a teacher's
   guide task is never answered with a learner's item and the other way round.

- **Built:** migration 00083 keeps a length a platform admin sets for a class and subject's book
  (`book_plan_extents`, 16 to 800 pages) and the book a *books* task asks a chapter of (`content_tasks.book`, the
  learner's book or the teacher's guide, only on a *books* task). The plan is worked out when asked
  (`/api/v1/curriculum/book-plans/classes/{class}/` and `…/subjects/{subject}/`, platform admins only): chapters are
  the class's topics in planner order, and each chapter's pages are its share of the periods by largest remainder, so
  they add up to the book (equal shares when a topic has no periods). A learner's book in Lower Secondary takes
  Appendix A's extent for the class and subject; every other book starts at 160 pages, and an admin's length replaces
  either until it is cleared. A chapter reads *Approved* when an approved item of the book's type (`textbook` or
  `teacher_guide`) for all of Maple holds the topic, whether placed on it or mapped to it by the alignment review;
  otherwise it follows the chapter's open task, then its items (*Changes requested*, *In review*, *Needs update*,
  *Draft*), else *Not started*. *Curriculum review › Development* gains *Gaps* and *Books*: a class's subjects with
  each book's pages, chapters and how many are approved, then a subject's book at a time with each chapter's pages,
  term, periods and status, its plan (competency, subtopics, outcomes and the items holding it) and *Assign Chapter*,
  whose brief starts from the chapter's plan, and *Set Length*. A chapter task is refused on an approved chapter, on
  one a teacher is writing or one waiting in review, and on a learner's book chapter while a teacher fills the
  topic's *books* gap (and the other way round); it is answered only with an item of its book's type, and the library
  offers *Teacher guide* only for a guide chapter Maple asked for. A teacher's guide task fills no gap in the coverage
  matrix. Since N6b, the brief ends with the parts the chapter holds.

### N6b: chapter structure

1. **A learner's book chapter** is submitted with its parts confirmed by its author: key words; competency and
   learning outcomes on its first page; an introduction; activities in the text, numbered by chapter; at least five
   exercises a learner can mark (p. 12); self-assessment; practical, project or home work where the topic calls for
   it; the Activity of Integration as its last activity (for S1–S4 Maple's own item from N4c, for S5–S6 from N5e,
   for P4–P7 Maple's primary item, or one written for the chapter on the same format); and a summary tied to the
   outcomes. A whole book adds its front matter, a glossary of at most three pages, an index and references.
2. **A teacher's guide chapter** confirms: background; the learning outcomes as the syllabus prints them; points to
   prepare; new terms; methods; materials; time; the procedure in the learner's book's order; assessment; follow-up;
   references; help for large classes and for high and low achievers; and the answers to the chapter's exercises. A
   teacher's guide names the learner's book it goes with.
3. **Teacher's guides are for staff.** The library, the reader, the subject library and search stop offering a
   `teacher_guide` to learners and parents; teachers, school leaders and admins see it beside its learner's book.
4. **Migration** (number taken at build time): the parts an author confirmed on an item, and a teacher's guide's
   learner's book.
5. **Checks:** a chapter cannot be submitted with a part unconfirmed; a learner never receives a teacher's guide
   through any list, search or link.

- **Built:** migration 00084 keeps the parts an author confirmed on an item and a teacher's guide's learner's book
  (`library_item_parts`: `parts`, `companion_item_id`, who confirmed them and when). A `textbook` or `teacher_guide`
  for all of Maple is refused, on adding and on every edit, until it confirms every part of its kind: a learner's
  book chapter's nine (`key_words` to `summary`) or a guide chapter's thirteen (`background` to `answers`); the 400
  names what is missing in words, and a part of the other kind is refused. A learner's book chapter may also confirm
  the whole book's `front_matter`, `glossary`, `index` and `references`. Every Maple item sits on a topic or a
  supplementary topic, so it is a chapter; the whole book's parts are confirmed on the chapter that carries them and
  are never required, a difference from point 1 until books are submitted whole (N6c). Only a guide names a
  `companion_book`, and it must be a Maple learner's book that isn't archived; an edit that sends no parts keeps
  them, and a school's own books, drafts and other types keep none. The library's list, count and item queries
  return a `teacher_guide` only to teachers, school staff and admins, so learners and parents never meet one in
  the library, search, the subject library, the reader, *Related Resources* or a link; continue-learning, assigned
  reading, the learner home's reading and remedial suggestions leave guides out, and a guide can't be shared with a
  class. The library's *Add* form shows *What this chapter holds* beside *Where it fits on the curriculum* when the
  item is a Maple learner's book or guide, with a count of the parts confirmed, the whole book's parts for a
  learner's book and, for a guide, the class and subject's Maple learner's books to pair it with; a chapter task's
  brief ends with the parts its book's chapter holds.

### N6c: the staged review

1. **Books follow NCDC's levels.** A learner's book or teacher's guide for all of Maple, and a chapter of one, is
   reviewed in four stages instead of 6c's one: *Subject review* (structure and conformity to the syllabus), *Quality
   assurance* (accuracy, language, assessment and the specimen score), *Design and layout* (pictures, layout,
   sensitivity and accessibility), then *Final approval*, after which it reads *Academically approved* and is
   published. Any stage can send it back to its author with a note, and it starts again at the stage that returned
   it. Each stage is decided by a reviewer who is neither the author nor the reviewer of an earlier stage, so a
   book needs at least two reviewers besides its author; Maple's platform admins and the academic reviewers 6c
   already allows can review. School-private books keep 6c's one review.
2. **The checks of each stage** are written in Maple's words from pp. 3–13: subject review checks every outcome is
   present, chapters follow the planner, time fits, content is organised as the syllabus is, generic skills and
   values are developed; quality assurance checks facts, British English at the level of an average learner,
   instructions every region reads the same way, assessment at three levels, self-marked exercises, problem solving,
   revision and the Activity of Integration; design and layout checks pictures (relevant, captioned, numbered,
   Ugandan, gender sensitive, used by the learner), page balance, sensitivity, readability at the reader's zoom
   (NR16) and accessibility (contrast, alternative text, a reading order the reader can speak).
3. **The specimen score.** Quality assurance scores a chapter out of 100 on Maple's restatement of the evaluation
   criteria (40 conformity, 60 content and presentation, NR18). The score is kept with the review and shown to the
   author and reviewers; final approval needs every check of every stage, and the score is advice, not a gate.
4. **On the pages that hold the work.** *Academic Review* shows a book's stage, the earlier stages' decisions and
   notes, that stage's checklist and, at quality assurance, the score sheet; *Your Submissions* shows the author
   where their book stands and what was asked.
5. **Migration:** a review's stage and score; earlier 6c reviews read as final approval.
6. **Checks:** a book cannot skip a stage; nobody decides two stages of one book; editing an approved book takes the
   label away and sends it back to subject review; a returned book restarts at the stage that returned it.

- **Decided while building:** point 1 asks both that nobody decides two stages of one book (four reviewers besides
  the author) and that a book needs at least two. Maple is built to the second: a stage is decided by anyone but
  the author and the reviewer who passed the stage just before it, so two reviewers can alternate through the four
  stages, and the reviewer who returned a book may decide it again once it is resubmitted. Reviewers are Maple's
  platform admins, who review everything for all of Maple; a school's academic reviewers keep 6c's one review of
  their school's library.
- **Built:** migration 00085 keeps each Maple book's current stage (`library_book_stages`) and gives a review its
  `stage` and quality assurance's `score_conformity` (0–40) and `score_content` (0–60), set together and only at
  quality assurance; earlier 6c reviews of Maple books read as final approval, a published book stands at final
  approval and one waiting at subject review. A `textbook` or `teacher_guide` for all of Maple, an administrator's
  included, is submitted at subject review, and every edit starts it there again; a book returned to its author
  restarts at the stage that returned it. Deciding a stage needs that stage's own checks, in Maple's words from
  point 2 (6c's checks at final approval), and quality assurance needs the score; passing a stage moves the book
  to the next and keeps it from learners, and only final approval publishes it and gives it *Academically
  approved*, so a chapter reads Approved in the book plan (N6a) only then. The author and the reviewer who passed
  the stage before are refused (403) and the book leaves their review queue. The item carries `review_stage` and
  every stage's decision (`stage_reviews`) for its author and reviewers. *Academic Review* shows a book's step out
  of four in the queue and, in the review, the four stages with those passed ticked, the earlier decisions with
  their notes and scores, that stage's checklist, the score sheet with its total at quality assurance, and *Pass
  Subject Review* to *Approve and Publish*; the library's cards and *Your Submissions* read *In Quality Assurance*
  or *Returned at Quality Assurance*, with the stage the book last passed, and an administrator's Maple book is
  added *after review*.

### N6d: books in use

1. **The topic.** The learner's topic workspace (CBC 4) and the subject library open the approved chapter for the
   topic in the reader, at its first page.
2. **The teacher.** The teacher's guide chapter is offered beside the topic's lessons in schemes of work and lesson
   plans (CBC 6d), and in the reader's *Related Resources* for staff only.
3. **Coverage.** The coverage matrix counts an approved chapter as *books* for its topic and outcomes; a teacher's
   guide stays out of the learner's counts.
4. **Checks:** a learner reaches the chapter for each topic that has one and never the guide; a teacher reaches both.

- **Decided while building:** points 2 and 3 were already true when N6d began. The reader's *Related Resources*
  come from the library's list, which has kept teacher's guides from learners and parents since N6b, so a guide is
  related for staff only; and the coverage matrix (7a) has counted a placed textbook as *books* only once it is
  approved, while a teacher's guide fills no gap. N6d adds a test for the first and keeps both. The reader opens a
  chapter where the learner left it, which is its first page the first time, as it does every book.
- **Built:** a topic's Maple chapter is the newest published learner's book for all of Maple that holds the topic,
  placed on it with an approved review in the topic's curriculum version or mapped to it by the alignment review,
  and its guide is the newest such teacher's guide. The learner's topic page carries the chapter and never the
  guide; the topic workspace in the subject library shows *Maple's Learner's Book* with the chapter marked
  *Academically Approved* above the topic's other resources, and the journey's *Read* step opens it first. A scheme
  of work's topics and a lesson plan carry both, and a scheme's week and the lesson plan show *Maple's books*, the
  learner's book chapter and the teacher's guide chapter *For teachers only*, each opening in the reader.

### Checks

- Every Lower Secondary book plan matches its class's planner: topics, order, terms and periods.
- No prototype, teacher's guide or specification text is stored or shown as a resource; the plan cites pages.
- A book reads *Academically approved* only after all four stages, decided by people other than its author.
- No screen shows a teacher's guide to a learner or parent.

## 13. N7: what this change builds

N7 finishes primary on the standard Lower Secondary already meets. Maple's CBC adaptation of P4–P7
([curriculum-primary.md](curriculum-primary.md)) gave every primary topic an Activity of Integration scored at Maple's
three levels and every subject two projects, but it was written before N4 set the item format, and P4 Mathematics
waited for its book. N7 comes in three parts, each shipped on its own: N7a adapts P4 Mathematics in the format from
the start, N7b brings P7 and P6's items to the format, and N7c does the same for P5 and P4, after which a test holds
every primary file to it. The P4 Kiswahili manual stays guidance: it is listed in the source library (N2) as a
reference and Maple offers no Kiswahili at primary, so nothing is adapted from it until Maple does.

### What the documents set

- **The Primary Four Mathematics Syllabus** (NCDC 2010, ISBN 978-9970-117-40-6, 32 pages) has no usable text layer,
  so it is read with on-device OCR, as the Science book was (PR8). It arranges P4 Mathematics in ten themes, sets,
  numeracy, geometry, graphs and data, measurement and algebra among them, and twelve topics in three terms with the
  periods it proposes for each: Term 1 set concepts (8), whole numbers to 100,000 (20), operations on whole numbers
  (20), patterns and sequences (12); Term 2 fractions (24), two-dimensional geometry (18), three-dimensional geometry
  (8), data handling (12); Term 3 money (16), time (16), length, mass and capacity (20), equations without letters
  (8). Each topic gives its sub-topics, what the learner should be able to do, the content and suggested methods, and
  asks that every learner be assessed before the topic ends.
- **The item format** is N4's (section 10): an Activity of Integration's output scored for relevance, accuracy and
  coherence, 0 to 3 each, and excellence, 0 or 1, with what each score looks like for that task; a project led by a
  driving question and ending in a product the learner presents (PBL standards, pp. 7–9). Edwin asked that primary
  assess what Lower Secondary assesses at the level for primary (primary plan §1), so primary takes the same grid,
  worded for a P4–P7 learner.

### What Maple has

- 24 primary syllabus files, P4 English, Integrated Science and Social Studies and all seven P5–P7 subjects, holding
  318 Activities of Integration (P7 93, P6 92, P5 107, P4 26) and 48 projects, none with a score grid or a driving
  question. Several projects already end with the learner presenting; the rest end with a report to the teacher.
- The import already carries a grid and a driving question from any file (N4c) and checks them with the activity
  rules, so primary needs only Maple's wording; nothing changes on the pages, which show a primary item's grid and
  driving question as they show a Lower Secondary one's.

### N7a: P4 Mathematics

1. **The source.** A migration adds the book to the primary version's sources (`ncdc-p4-maths-2010`, the code the
   source library gives it), and the P6 row of the primary plan becomes N7a.
2. **The subject.** `p4/mathematics.yaml` adapts the twelve topics in their terms with the book's proposed periods,
   each with its competency, sub-topics, learning outcomes by kind and the pages it comes from, in Maple's words. The
   themes are not a level Maple keeps; a topic's theme stays in its file's notes.
3. **The items, in the format from the start.** Each topic's Activity of Integration has Maple's three-level rubric
   and its score grid, and the subject's two projects have a driving question and a milestone where the learner
   presents.
4. **Checks:** the topics, terms and periods match the book; the import writes 12 topics and their items on a
   scratch database; the format test holds the file.

- **Built:** migration 00086 adds `ncdc-p4-maths-2010` to the primary sources, and `p4/mathematics.yaml` adapts the
  book's twelve topics in its terms with its proposed periods (60, 62 and 60), 43 learning outcomes, each topic's
  Activity of Integration with Maple's rubric, its score grid and the expected results in the teacher's notes, and
  two projects, *Our school in numbers* and *A fair snack stall for sports day*, each led by a driving question and
  ending with the learners presenting. Two places where the book disagrees with itself join the primary register as
  PR9: perimeter and area are taught once, in Length, Mass and Capacity, and division covers remainders. A test holds
  the file to the book's plan and starts the primary format test with it; the import writes 12 topics, 43 outcomes,
  12 Activities of Integration with their grids and 2 projects with their driving questions, and a P4 learner meets
  the grid on the activity's page as an S1 learner does.

### N7b: P7 and P6 in the format

- Each Activity of Integration of P7 and P6 (185) gains a score grid in Maple's words for its task, at a primary
  learner's level: what scores 3, 2 and 1 for relevance, accuracy and coherence, and what earns the excellence point.
  Each project (28) gains its driving question and, where it ends in a report only, a milestone where the learner
  presents to the class, the school or the family.
- Subject by subject, P7 first as the reference class, as N4c went; the format test grows a file at a time.
- **Built:** P7 Mathematics, 11 grids and its two projects' driving questions; the tuck shop project's last
  milestone now has the learners present their sales to the class and the head teacher. P7 English, 7 grids, which
  judge accuracy by the language and layouts each task asks for, and two driving questions; both projects already
  ended with the learners presenting. P7 Integrated Science, 8 grids, which judge accuracy by the science and any
  working, such as the moments that lift a bag of flour, and two driving questions. P7 Social Studies, 10 grids, which
  judge accuracy by places, dates and terms set rightly on the map and in the account, and two driving questions.
  P7 Religious Education, 25 grids for its Christian and Islamic topics, which judge accuracy by the passage, story,
  rite or teaching retold rightly, and two driving questions.
  P7 Local Language, 8 grids, which judge accuracy by the grammar and layouts each task asks for in the local
  language, and two driving questions.
  P7 Creative Arts and Physical Education, 24 grids across music, dance and drama, physical education and art,
  which judge accuracy by the technique, rules and working each task asks for, and two driving questions; the make,
  pack and sell project's last milestone now has the learners present their sales to the class. All of P7 is done.
  P6 Mathematics, 12 grids, and two driving questions; the savings club's last milestone now has the learners
  present the savings, the interest and each share to the members.
  P6 English, 6 grids, and two driving questions; the road safety week's last milestone now has the learners
  present their report's findings at assembly.
  P6 Integrated Science, 12 grids, and two driving questions; the plant investigation's last milestone now has the
  learners present which method grew better plants.
  P6 Social Studies, 5 grids, and two driving questions; the community campaign's last milestone now has the
  learners present its results to local leaders.
  P6 Local Language, 9 grids, and two driving questions.
  P6 Religious Education, 25 grids, and two driving questions; both projects' last milestones now have the
  learners present what they did and learnt.
  P6 Creative Arts and Physical Education, 23 grids, and two driving questions; the craft business's last milestone
  now has the learners present the profit or loss and what they would change. N7b is built: 185 grids, 93 for P7 and
  92 for P6, and 28 driving questions, with every P7 and P6 file in the primary format test. N7c is next.

### N7c: P5 and P4 in the format

- P5 (107 Activities of Integration, 14 projects) and P4's other three subjects (26 and 6) follow as N7b did.
- **Built:** P5 Mathematics, 13 grids, and two driving questions; the class shop's last milestone now has the
  learners present the sales, the average and the profit or loss to the class.
  P5 English, 8 grids, and two driving questions.
  P5 Integrated Science, 12 grids, and two driving questions.
  P5 Social Studies, 12 grids, and two driving questions.
  P5 Local Language, 9 grids, and two driving questions.
  P5 Religious Education, 25 grids, and two driving questions.
  P5 Creative Arts and Physical Education, 28 grids, and two driving questions. All of P5 is done: 107 grids and 14
  driving questions.
  P4 English, 8 grids, and two driving questions; the market day's last milestone now has the learners present
  what sold best.
  P4 Integrated Science, 12 grids, and two driving questions; the crop plot gains a last milestone where the
  learners present the harvest and its value, as it ended with a record only.
  P4 Social Studies, 6 grids, and two driving questions. N7c is built: 133 grids, 107 for P5 and 26 for P4's
  other three subjects, and 20 driving questions.
- The test now reads every primary file (`data/ug-primary/p[4-7]/*.yaml`, at least 25), so a subject added later
  (P4 Religious Education, Local Language and Creative Arts and Physical Education when their books are held) follows
  the format from the start. With N7a and N7b, all 330 primary Activities of Integration are scored on a grid and
  all 50 primary projects are led by a driving question and end with the learners presenting. N7 is built.

The levels stay the competency evidence at primary as at Lower Secondary; a grid's score is never shown as a PLE
result.

### Checks

- Every primary Activity of Integration has a grid with all ten descriptions, written for its task.
- Every primary project has a driving question of at most 300 characters and a milestone where the learner presents.
- P4 Mathematics matches its book's topics, terms and periods, with no text of the book stored.

## 14. N8: what this change builds

N8 brings school life after lessons into Maple: the co-curricular time the Lower Secondary timetable keeps from 2:55
to 4:30 pm, recorded and reported as NCDC's guideline sets out, and guidance and counselling for the staff who give
it. It comes in three parts, each shipped on its own: N8a sets up a school's co-curricular programme and the record
a patron keeps for each learner, N8b carries that record to the learner's portfolio and term report, and N8c gives
counsellors and teachers a guide in Maple's words and a confidential record of the sessions they hold.

### What the documents set

- **Guidelines on the Utilisation of School Time between 2:55 pm and 4:30 pm** (NCDC 2024, ISBN 978-9970-494-70-5,
  `ncdc-lsc-school-time-2024`) keep that time for co-curricular work: learner-led, facilitated by a teacher, and
  meant to build the competencies lessons do not reach (pp. 1–2). It names eight kinds of activity, self-study,
  debates, project work, clubs and societies, games and sports, community work, field visits and guidance and
  counselling, and says how each is run (pp. 3–12): debate topics shared in advance, community work on a roster
  that gives every learner a turn, field visits prepared with the site, tasks, tools and safety rules and followed by
  a reflection, and counselling in a private place during co-curricular time. Clubs fall in six areas: academic,
  humanitarian and service, environment and sustainability, entrepreneurship and innovation, arts, culture and
  media, and sports and wellness (pp. 6–8), and learners should join more than one over their school years.
- **Recording** (pp. 12–14): co-curricular work is described, not scored or graded. A school keeps a record for each
  learner of attendance, participation, interest, teamwork, initiative, leadership, skills and conduct, and the
  guideline's checklist gives each area its own three or four words (attendance and punctuality, for example, runs
  from excellent to needs improvement, and leadership from strong to not demonstrated), with a comment, who assessed
  and when. The record joins the learner's portfolio and is used to recognise effort, talents and merit.
- **Integration of Guidance and Counselling** (NCDC 2019, Accelerated Education Programme,
  `ncdc-aep-guidance-counselling-2019`) is a resource book for teachers of learners who have lived through conflict
  and displacement. Its text layer is unreadable, so it is read with on-device OCR as PR8 set. It covers the aims of
  guidance and counselling, the life skills of knowing oneself, living with others and making decisions, how
  learners differ, HIV and substance abuse, and the counselling session in three stages, opening, gathering
  information with the learner's permission to take notes, and ending with a plan, a referral where the counsellor
  cannot help, and a follow-up (pp. 35–36); then the counsellor's attitudes and skills, confidentiality, referral,
  follow-up and closing, and individual and group counselling (pp. 36–44).

### What Maple has

- A school's timetable (`scheduling_timetableslot`), daily class register (`attendance_dailyregister`), term report
  card (`grading_reportcard` with the class teacher's and head teacher's remarks) and the learner's portfolio from
  7c; Admin › Academics with the school's subject offerings (6a) and accommodations (6b); Teach › Class spaces for a
  teacher's groups; and the counsellor role, which reaches the teacher pages. There is no co-curricular activity,
  membership or record, and no counselling record: the only counselling in Maple is Career Compass's call with a
  career counsellor, which is a different service.
- Students never use AI (the operational AI mandate), and nothing in N8 changes that.

### N8a: a school's co-curricular programme and record

- A school leader sets up the programme in Admin › Academics beside the subject offerings: each activity of one of
  the eight kinds (a club also has its area), its patron or patrons from the school's staff, the classes it is open
  to and when it meets. The Lower Secondary timetable shows the 2:55–4:30 pm block with the activities that meet in
  it; a primary school sets its own time.
- Learners join or are placed by the patron; a learner may belong to several activities, and the programme shows
  which learners belong to none, so the school can follow the guideline's advice that every learner takes part.
- The patron keeps the activity in Teach › Class spaces, where their classes already are: who came to each meeting,
  and once a term each member's record on the guideline's eight areas, each on its own words, with a comment. A
  roster takes community work and field visits in turns, and a field visit holds its preparation (site, tasks,
  tools, safety rules and the parents' consent) and its reflection.
- **Built when:** a school can run its programme, a patron can take a meeting's attendance and write the term's
  record, and nothing in it is a score, a grade or a mark.
- N8a is built. Migration 00087 holds the programme: activities of the eight kinds, with a club's area, their
  classes, patrons and members, each meeting's attendance, the term's record on the eight areas in the
  guideline's words (leadership may be left out, as not every learner shows it), the roster's turns and a field
  visit's preparation and reflection; the database refuses any other word, so nothing can hold a score. The API
  in `api/internal/cocurricular` lets a school's headteacher, deputy and director of studies change the programme
  and keep any activity on it, and an activity's patrons, while they are on the school's staff, keep that activity
  and no other. Admin › Academics gains a Co-curricular Programme section and table for those three
  roles, with the learners who belong to no activity; the timetable shows each activity on its day, and the 2:55–4:30
  pm block for a Lower Secondary school. Teach › Class spaces gains a Co-curricular tab for a patron, where each
  activity keeps its members, attendance, term record and, for community work and field visits, the roster; a
  field visit also keeps the parents' consent for each member. The patron places learners; from N8b a learner may
  also join an activity open to their class from the portfolio.

### N8b: the record in the portfolio and the term report

- The learner's portfolio in Learn › Progress gains the co-curricular record: the activities they belong to, what
  their patrons wrote each term in the guideline's words, and any responsibility or commendation the school gave.
  Parents see it on the child's progress as they see the rest.
- The term report card carries a short co-curricular section from the same record, beside the class teacher's
  remarks, and Report Cards shows a school leader which learners have no record before the term's cards are
  published.
- **Built when:** the record a patron writes appears, unchanged and unscored, on the learner's portfolio, the
  parent's view and the term report.
- N8b is built. `GET /api/v1/learner/co-curricular/` gives a learner their own record, and a parent each approved
  child's: the activities they belong to, or once belonged to, with when they meet, their patrons and each term's
  record in the guideline's words area by area with the patron's comment, and, for a learner alone, the activities
  at their school open to their class. A learner joins one with `POST .../{activity}/join/`, only for themselves and
  only where it is open to their class; a parent only reads. The co-curricular record card sits at the end of the
  portfolio in Learn › Progress and on the parent's Academics page. A term report card carries the term's record
  (`co_curricular` on the report) in a Co-curricular section above the remarks, and Report Cards shows a school's
  headteacher, deputy and director of studies, for the chosen term, which learners with a card have no record yet
  and which of them belong to no activity (`GET /api/v1/schools/{school}/co-curricular/unrecorded/`). None of it
  carries a score, a grade or a mark. Responsibilities and commendations are not yet kept: Maple holds no record of
  them, so they wait for a later phase.

### N8c: guidance and counselling for staff

- A guide for counsellors and teachers, in Maple's words with page references, never NCDC's text: the three stages
  of a session, the counsellor's attitudes and skills, confidentiality, when and how to refer, follow-up and
  closing, individual and group counselling, and the life skills the book sets out. It sits with the teacher guides
  in the library (N6b), hidden from learners, and Teach › Class spaces links to it.
- A confidential counselling record for the counsellor role and the teachers a school names to counsel: the learner,
  the date, individual or group, the area (academic, career or psychosocial, the guideline's three), whether the
  learner agreed to notes being kept, a short plan, any referral and the follow-up date. Only its author reads the
  notes; a school leader sees how many sessions were held and which follow-ups are due, never what was said.
  Nothing in it reaches a learner, a parent, a report, the School Network or any AI, and a concern for a child's
  safety goes through Safeguarding & Support as it does today.
- Sessions are booked in the co-curricular time, so counselling stays out of lessons as the guideline asks.
- **Built when:** a counsellor can hold, record and follow up a session that no one else can read, and every
  member of staff can open the guide.
- N8c is built. `GET /api/v1/counselling/guide/` gives every member of staff the guide in Maple's words, thirteen
  sections from what counselling at school is for to the three stages of a session, the attitudes and listening
  skills, keeping the relationship safe, referral, follow-up and closing, individual and group counselling, life
  skills, knowing one's learners and drugs and other substances, each with the pages of Integration of Guidance and
  Counselling (NCDC, 2019) or the Lower Secondary school-time guideline it follows; learners and parents are refused
  it. Teach › Class spaces gains a Counselling tab for every teacher with the guide. A member of staff with the
  counselor role, or a teacher a school's headteacher, deputy or director of studies names to counsel, records a
  session there (`POST /api/v1/counselling/`): the school, the date, individual with one learner or group with two
  or more, the area, notes only when the learner agreed to them, the plan, any referral and the follow-up date. They
  change the plan, referral or follow-up later or close the session (`PUT /api/v1/counselling/{session}/`). Every
  query that returns a session names its author, so the API answers no one else, a school's leaders included, and
  the tests prove each refusal. Admin › Academics gains a Guidance & Counselling section and table for the school's
  three leads (`GET /api/v1/schools/{school}/counselling/`): the term's sessions by style and area, how many were
  referred, the follow-ups due within a week or overdue by counsellor and day, and who counsels, where they name or
  remove a teacher; it never holds what was said or with whom. Migration 00089 holds it.
- Decided while building: the guide lives in the API as Maple's own text (`api/internal/counselling/guide.go`),
  not in the library with the teacher guides, because the library's teacher guides are chapters placed on a
  topic and this guide belongs to no topic; Teach › Class spaces links to it as planned. Any member of staff
  reads it: a teacher, school or admin account, or anyone on a school's staff. A session is deleted with its author,
  as no one else could ever read it. A teacher taken off a school's counsellors keeps their past sessions to read
  but records no more there. The co-curricular programme's guidance and counselling kind (N8a) is where a school
  books the time; the record itself does not link to an activity, so nothing about a session shows in the
  activity's attendance.

### Checks

- Co-curricular work is never shown as a score, grade or mark anywhere a learner, parent or report sees it.
- A counselling note is readable by its author alone, and the API refuses it to every other role, school leaders
  included; tests prove each refusal.
- No NCDC text is stored: the guide and every label are in Maple's words, with the guideline's page references.
