# KICD subjects by level, grade and term (Kenya CBE, Grades 4–12)

Researched 16 December 2026 from the Kenya Institute of Curriculum Development's own site, kicd.ac.ke. Edwin asked for
"all the KICD subjects organized by level, grade, term/semester". This file lists what KICD publishes, where each
fact comes from, and what KICD does not say. Nothing in it is Maple's own material, and nothing has been loaded into
Maple's database yet.

## Sources

| Level | Grades | KICD page that lists the designs |
| --- | --- | --- |
| Upper Primary | 4–6 | https://kicd.ac.ke/cbc-materials/curriculum-designs/upper-primary-designs/ |
| Junior School | 7–9 | https://kicd.ac.ke/cbc-materials/curriculum-designs/junior-school-designs/ |
| Senior School | 10–12 | https://kicd.ac.ke/cbc-materials/curriculum-designs/senior-school-designs/ |

Each subject on those pages opens a curriculum design (a PDF shown in Google Drive's viewer). The design's own link is
given beside every subject below as `https://drive.google.com/file/d/<id>/preview`. Upper Primary and Junior School
designs say "First Published 2017, Revised 2024"; KICD rationalised the learning areas in 2024 (Foreword of each
design). Lower Primary (Grades 1–3) and Pre-Primary are on KICD's site too but are outside Maple's Kenyan range.

## Terms and semesters: what KICD says

- **No term or semester split.** No design divides its strands by term. Each design gives strands, sub-strands and a
  suggested number of lessons per sub-strand for the whole year, and adds that the suggested number "may be less or
  more depending on the context" (for example, Grade 4 Mathematics, summary of strands).
- **Terms appear only in passing.** Some designs ask teachers to stagger project milestones "across the 3 terms of the
  academic calendar" (for example, Grade 8 Hindu Religious Education). That confirms a three-term year but gives no
  allocation.
- **No semesters** appear in any Grade 4–12 design.
- **Term dates come from the Ministry of Education, not KICD.** The Ministry's school calendar circular of 9 October
  2025 sets three terms for 2026 (Term 3: 24 August to 23 October 2026, then KPSEA, KJSEA and KCSE). Reported by
  [The Star](https://www.the-star.co.ke/news/2025-10-13-government-releases-2026-academic-calendar) and
  [Kenyans.co.ke](https://www.kenyans.co.ke/news/117088-education-ministry-releases-2026-school-calendar-new-term-and-exam-dates);
  the circular itself was not read.
- **So Maple must make the term split itself** (a scheme of work), and must label it as Maple's, never as KICD's.

## Lessons per week (from the designs' own allocation tables)

Every lesson is 40 minutes at Junior and Senior School (stated in the tables). Upper Primary's table does not state
the lesson length.

**Upper Primary (Grades 4–6)**, "Lesson allocation at Upper Primary", for example Grade 4 English design:
English 5, Kiswahili or Kenya Sign Language 4, Mathematics 5, Religious Education 3, Science and Technology 4,
Agriculture 4, Social Studies 3, Creative Arts 6, Pastoral/Religious Instruction Programme 1. Total 35.

**Junior School (Grades 7–9)**, "Lesson allocation", for example Grade 8 Hindu Religious Education design:
English 5, Kiswahili or Kenya Sign Language 4, Mathematics 5, Religious Education 4, Social Studies 4,
Integrated Science 5, Pre-Technical Studies 4, Agriculture 4, Creative Arts and Sports 5, Pastoral/Religious
Instruction Programme 1. Total 40 + 1.

**Senior School (Grades 10–12)**, "Table 2: Lesson distribution at Senior School", for example Grade 12 Woodwork
design: English 5, Kiswahili 5, Essential or Core Mathematics 5, Community Service Learning 3, three electives at 5
each, Physical Education 3, ICT Skills 2, Pastoral/Religious Instruction Programme 1, learner personal or group study
1. Total 40.

## Subjects by level and grade

### Upper Primary, Grades 4, 5 and 6 (15 designs each)

The same 15 learning areas have a design for each of Grades 4, 5 and 6: English, Kiswahili, Mathematics, Science and
Technology, Agriculture, Social Studies, Creative Arts, Christian Religious Education, Hindu Religious Education,
Islamic Religious Education, Arabic, French, German, Indigenous Language and Mandarin.

The allocation table counts one Religious Education slot (learners take one of CRE, HRE or IRE) and one
"Kiswahili / Kenya Sign Language" slot. Arabic, French, German, Indigenous Language and Mandarin have designs but no
row in the allocation table, so KICD does not say where they sit in the week.

### Junior School, Grades 7, 8 and 9 (16, 16 and 15 designs)

English, Kiswahili, Mathematics, Integrated Science, Social Studies, Agriculture, Pre-Technical Studies, Creative Arts
and Sports, Christian Religious Education (Grades 7 and 8 only on KICD's page), Hindu Religious Education, Islamic
Religious Education, Arabic, French, German, Indigenous Language and Mandarin.

KICD's Junior School page lists no Christian Religious Education design for Grade 9. That looks like a gap on the
page rather than a removed subject, since CRE is the Religious Education option for most learners, but KICD does not
say. **Unverified: Grade 9 CRE design.**

### Senior School, Grades 10, 11 and 12 (39 designs each)

KICD's page lists the same 39 subjects for each grade, grouped on the page as follows:

- Core: English, Kiswahili, Core Mathematics or Essential Mathematics, Community Service Learning (allocation table).
- Languages: English, Kiswahili, Literature in English, Fasihi ya Kiswahili, Indigenous Languages, Arabic, French,
  German, Mandarin Chinese.
- Sciences and mathematics: Biology, Chemistry, Physics, General Science, Core Mathematics, Essential Mathematics.
- Applied sciences: Agriculture, Home Science, Computer Studies, Information Communication Technology.
- Humanities and business: Business Studies, Geography, History and Citizenship, Christian, Hindu and Islamic
  Religious Education, Community Service Learning.
- Arts and sports: Fine Arts, Music and Dance, Physical Education, Sports and Recreation, Theatre and Film.
- Technical: Aviation, Building Construction, Electricity, Marine and Fisheries Technology, Media Technology,
  Metalwork, Power Mechanics, Woodwork.

The grouping above follows the subjects' order on KICD's page; KICD's pathway rules (STEM, Social Sciences, Arts and
Sports Science) are in `docs/kenya-assessment-chain.md`, not repeated here.

### How this compares with Maple's Kenyan subjects today

Maple's migrations `00287_kenya_curriculum.sql` and `00290_kenya_senior_school.sql` already hold the core subjects.
Differences from KICD's lists:

- Grades 4–9: Maple has no Arabic, French, German, Mandarin or Indigenous Language. KICD has a design for each.
- Grades 10–12: Maple has no Information Communication Technology (KICD lists it beside Computer Studies) and no
  Physical Education as a subject. Maple names `KE_WOOD_TECH` "Wood Technology"; KICD's design is "Woodwork".
- Maple has Kenya Sign Language (`KE_KSL`, `KE_SIGN_LANG`). KICD's regular designs pages have no KSL design; it sits
  with the special needs designs, which were not read.

## Strands and sub-strands by grade

### Grade 4 (Upper Primary)

#### English ([design](https://drive.google.com/file/d/1o3j3bJwiqJyerdZIFPDJaSprYdTp3Eu1/preview))

- Themes: 1.0 THE FAMILY; 2.0 FAMILY CELEBRATIONS (others not read)
- Sub-strands (suggested lessons): 1.1.1 Pronunciation and Vocabulary (3); 1.2.1 Extensive Reading (3); 1.3.1 Word Classes: Determiners (3); 1.4.1 Functional writing (3); 2.1.1 Pronunciation and Vocabulary (3); 2.2.1 Intensive Reading (3); 2.3.1 Word Classes: Nouns (3); 2.4.1 Creative Writing (3); 3.1.1 Pronunciation and Vocabulary (3); 3.2.1 Intensive Reading: Comprehension (3); 3.3.1 Language pattern (3); 3.4.1 Mechanics of Writing: Handwriting (3); 4.1.1 Pronunciation and Vocabulary (3); 4.2.1 Intensive Reading: Visuals (3); 4.3 Grammar in Use Word classes: Pronouns (3); 4.4.1 Functional Writing (3); 5.1.1 Pronunciation and Vocabulary (3); 5.2.1 Extensive Reading (3); 5.3.1 Word Classes: Adjectives (3); 5.4.1 Creative Writing (3); 6.1.1 Pronunciation and Vocabulary (3); 6.2.1 Intensive Reading (3); 6.3.1 Word Class: Determiners (3); 6.4.1 Creative Writing (3); 7.1.1 Pronunciation and Vocabulary (3); 7.2.1 Extensive Reading: Independent Reading (3); 7.3.1 Word classes: verb aspect (3); 7.4.1 Mechanics of writing: Punctuation (3); 8.1.1 Pronunciation and Vocabulary (3); 8.2.1 Reading Fluency (2); 8.3.1 Word Classes (3); 8.4.1 Creative Writing (3); 9.1.1 Pronunciation and Vocabulary (2); 9.2.1 Intensive Reading (3); 9.3.1 Word Classes: Adverbs (3); 9.4.1 Punctuation (3); 10.1.1 Pronunciation and Vocabulary (2); 10.2.1 Intensive Reading (3); 10.3.1 Word Class: Conjunctions (3); 10.4.1 Creative Writing (3); 11.1.1 Pronunciation and Vocabulary (2); 11.2.1 Intensive Reading (3); 11.3.1 Language Patterns (3); 11.4.1 Mechanics of writing: Spelling (2); 12.1.1 Pronunciation and Vocabulary (2); 12.3.1 Word classes: verb aspect (3); 12.4.1 Guided Composition (3); 13.1.1 Pronunciation and Vocabulary (3); 13.2.1 Extensive Reading: Independent Reading (3); 13.3.1 Word Class: Prepositions (2); 13.4.1 Spelling (2)
- Check: read lessons add up to 145, the design says 150: some sub-strands were missed.

#### Kiswahili ([design](https://drive.google.com/file/d/1MO1ddc7tFvcpKYy7Trr4VBhllBmwKntW/preview))

- Themes: 1.0 NYUMBANI; 2.0 NIDHAMU MEZANI; 3.0 MAVAZI; 4.0 DIRA; 5.0 USHAURI-NASAHA; 6.0 BENDERA YA TAIFA; 7.0 MATUNDA NA MIMEA; 8.0 WANYAMA WA PORINI; 9.0 AFYA BORA; 10.0 KUKABILIANA NA UHALIFU; 11.0 MAPATO
- Sub-strands (suggested lessons): 1.1.1 Matamshi Bora (2); 1.2.1 Kusoma kwa Ufahamu (2); 1.3.1 Insha ya Wasifu (2); 1.4.1 Nomino (2); 1.4.2 Vitenzi (2); 1.4.3 Vivumishi (2); 2.1.1 Maamkuzi na Maagano (2); 2.2.1 Kusoma kwa Kina (2); 2.3.1 Insha ya Masimulizi (2); 2.4.1 Viwakilishi (2); 2.4.2 Vielezi (2); 3.1.1 Vitendawili (2); 3.2.1 Kusoma kwa Ufasaha (2); 3.3.1 Kuandika kwa Tarakilishi (2); 3.4.1 Viunganishi (2); 3.4.2 Vihusishi (2); 3.4.3 Vihisishi (2); 4.1.1 Maneno ya Upole (2); 4.2.1 Kusoma kwa Mapana (2); 4.3.1 Barua ya Kirafiki (2); 4.4.1 Ngeli ya A-WA (4); 5.1.1 Methali (2); 5.2.1 Kusoma kwa Ufahamu Shairi (2); 5.3.1 Insha ya Maelezo (2); 5.4.1 Ngeli ya U-I (4); 6.1.1 Ushairi (2); 6.2.1 Kusoma kwa Kina (2); 6.3.1 Insha ya Wasifu (2); 6.4.1 Ngeli ya LI-YA (4); 7.1.1 Nahau (2); 7.2.1 Kusoma kwa Mapana Matini (3); 7.3.1 Insha ya Maelezo (2); 7.4.1 Ngeli ya KI-VI (4); 7.4.2 Ngeli ya LI-LI (4); 8.1.1 Visawe (2); 8.2.1 Kusoma kwa Ufahamu Mchezo wa kuigiza (2); 8.3.1 Insha ya Masimulizi (2); 8.4.1 Mnyambuliko wa Vitenzi (4); 9.1.1 Mazungumzo ya Kimuktadha Miktadha isiyo rasmi (2); 9.2.1 Kusoma kwa Mapana Matini ya kujichagulia (2); 9.3.1 Insha ya Maelezo (2); 9.4.1 Vinyume vya Nomino (3); 10.1.1 Tashbihi (2); 10.2.1 Kusoma Kidijitali (2); 10.3.1 Insha ya Masimulizi (2); 10.4.1 Nyakati na Hali (4); 11.1.1 Masimulizi (2); 11.2.1 Kusoma kwa Ufasaha (2); 11.3.1 Barua ya Kirafiki (2); 11.4.1 Ukanushaji (3); 11.4.2 Ukubwa na Udogo wa Nomino (2); 11.4.3 Udogo wa Nomino (2)
- Check: read lessons add up to 121, the design says 120: one or more readings are off by a lesson.

#### Mathematics ([design](https://drive.google.com/file/d/1o5tDq16yC0Jj1h6zb9mo3dsxtjqXUk4G/preview))

- Strands: 1.0 Numbers; 2.0 Measurement; 3.0 Geometry; 4.0 Data Handling
- Sub-strands (suggested lessons): 1.1 Whole Numbers (10); 1.2 Addition (8); 1.3 Subtraction (8); 1.4 Multiplication (8); 1.5 Division (8); 1.6 Fractions (6); 1.7 Decimals (10); 1.8 Use of letters (6); 2.1 Length (10); 2.2 Area (8); 2.3 Volume (8); 2.4 Capacity (8); 2.5 Mass (8); 2.6 Time (10); 2.7 Money (8); 3.1 Position and Direction (5); 3.2 Angles (5); 3.3 Plane Figures (6); 4.1 Data (10)
- Check: lessons add up to the design's total of 150.

#### Science and Technology ([design](https://drive.google.com/file/d/1jbAvVAWmif-toAfPShQm9UujN7bZ0luX/preview))

- Strands: 1.0 Living Things and their Environment; 2.0 Matter; 3.0 Force and Energy
- Sub-strands (suggested lessons): 1.1 Plants (12); 1.2 Animals (12); 1.3 Human Digestive System (16); 2.1 Properties of Matter (14); 2.2 Management of Solid Waste (16); 2.3 Water Conservation (12); 3.1 Force and its effects (12); 3.2 Light (14); 3.3 Heat (12)
- Check: lessons add up to the design's total of 120.

#### Agriculture ([design](https://drive.google.com/file/d/1xfUKusjuRlNi22arhYCWy3IS_obPhcvL/preview))

- Strands: 1.0 Conservation of Resources; 2.0 Food Production Processes; 3.0 Hygiene Practices; 4.0 Production Techniques
- Sub-strands (suggested lessons): 1.1 Soil Conservation (7); 1.2 Water Conservation (7); 1.3 Fuel Conservation (7); 1.4 Conserving Wild Animals (8); 2.1 Direct Sowing of Tiny Seeds (8); 2.2 Growing Fruits (16); 2.3 Uses of Domestic Animals (8); 2.4 Balanced Meal (9); 2.5 Cooking Food (11); 3.1 Personal Hygiene (10); 3.2 Domestic Hygiene (9); 3.3 Cleaning Personal Protective Equipment (9); 4.1 Making Tacking Stitches (11)
- Check: lessons add up to the design's total of 120.

#### Social Studies ([design](https://drive.google.com/file/d/1I81sEkJJz7zj2rp4thpUN3MOlHPK5-mG/preview))

- Strands: 1.0 Natural and Built Environments; 2.0 People and Population; 3.0 Social Organisations; 4.0 Resources and Economic Activities; 5.0 Citizenship and Governance in Kenya
- Sub-strands (suggested lessons): 1.1 Compass Direction (6); 1.2 Location and size of the County (5); 1.3 Physical features in the County (5); 1.4 Seasons in the County (4); 1.5 Historic Built Environments in the County (5); 2.1 Interdependence of people (6); 2.2 Population Distribution (5); 3.1 Aspects of Traditional Culture in the County (4); 3.2 The School (3); 4.1 Economic activities in the County (4); 4.2 Industries in the County (6); 4.3 Enterprise Project at School (7); 5.1 Good Citizenship in School (4); 5.2 Peace (4); 5.3 Child Rights (4); 5.4 Democracy in school (3); 5.5 Children's Government in school (4); 5.6 Community Leadership (5); 5.7 The County Governments in Kenya (6)
- Check: read lessons add up to 90 (3 a week for 30 weeks); the design states no total.

#### Creative Arts ([design](https://drive.google.com/file/d/1NhyGe8EsZLgubbxwEvva-sNUPxDHR8r1/preview))

- Strands: 1.0 Creating and Executing; 2.0 Performing and Displaying; 3.0 Appreciation in Creative Arts
- Sub-strands (suggested lessons): 1.1 Percussion Musical Instruments (Drawing) (17); 1.2 Netball (15); 1.3 Painting and Montage (15); 1.4 Rhythm (15); 1.5 Melody (15); 2.1 Athletics (18); 2.2 Gymnastics (15); 2.3 Songs (15); 2.4 Photography (10); 2.5 Descant Recorder (15); 3.1 Analysis of Creative Arts works (15)
- Check: read lessons add up to 165, the design says 180: some sub-strands were missed.

#### Christian Religious Education ([design](https://drive.google.com/file/d/1vW3aipLZDPSkl2z29W7RbBEEUrCdEbt7/preview))

- Strands: 1.0 Creation; 2.0 The Holy Bible; 3.0 The Life of Jesus Christ; 4.0 Christian Values; 5.0 The Church; 6.0 Morality and Social Media
- Sub-strands (suggested lessons): 1.1 Self-awareness (2); 1.2 Thoughts and feelings (3); 1.3 Making choices (3); 1.4 My Family (3); 1.6 Attributes of God (2); 2.1 The Inspired Word of God (3); 2.2 Zacchaeus the Tax Collector (3); 2.3 Balaam's Donkey (3); 2.4 Samson kills a Lion (2); 2.5 Joseph interprets a Dream (3); 2.6 Bible Patriarchs: Abraham (2); 3.1 The Annunciation (3); 3.3 Healing of Blind Bartimaeus (3); 3.4 Healing; 3.5 Jesus raises a Widow's Son (2); 3.6 Forgiveness (2); 3.7 Helping the Needy (2); 3.8.1 Parable of the lost coin (2); 3.8.2 Parable of the mustard seed (3); 3.9 Nicodemus' encounter with Jesus Christ (3); 4.1 Trust (3); 4.2 Truthfulness (3); 4.3 Obedience (3); 4.4 Love (3); 4.5 Responsibility (2); 4.6 Holiness (4); 5.1 House of God (2); 5.2 The Early Church (3); 5.3 Standing Firm in Faith (3); 5.4 The Lord's Prayer (3); 5.5 Fruit of the Holy Spirit (3); 5.6 Self-control (2); 6.1 Use of Social Media (2)
- Check: read lessons add up to 85 and 1.5 and 3.2 were not read; the design states no total.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/15TMyiOpDL71sr6ZLCn-M-w30XHksCdTy/preview))

- Strands: 1.0 Creation; 2.0 Manifestations of Paramatma; 3.0 Scriptures; 4.0 Worship; 5.0 Sadachaar; 6.0 Yoga; 7.0 Principles of Dharma; 8.0 Utsav (Social festivals)
- Sub-strands (suggested lessons): 1.1 Panch Mahabhoot (10); 2.1 Enlightened Beings (10); 3.1 Essence of Scriptures (10); 4.1 Dainik Prarthana (Daily Prayers) (10); 5.1 Aspects of Integrity (10); 6.1 Pranayam and asanas (10); 7.1 Virtues of Righteousness (10); 8.1 Social and National Festivals (10); 8.2 Indian Traditional Calendar (10)
- Check: read lessons add up to 90 (3 a week for 30 weeks); the design states no total.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/1ifDV-yVjmntZvnU-7WPLxLLDuborohUh/preview))

- Strands: 1.0 Qur'an; 2.0 Hadith; 3.0 Pillars of Iman; 4.0 Devotional Acts; 5.0 and 6.0 not read; 7.0 History of Islam
- Sub-strands (suggested lessons): 1.1 Selected Surahs; 2.1 Hadith on Prophet Muhammad as model of character (3); 2.2 Hadith on Etiquette of Eating (3); 2.3 Hadith on brushing teeth (3); 2.4 Hadith on physical fitness (3); 3.1 Attributes of Allah (4); 3.2 Belief in angels (4); 3.3 Prophets in the Quran (6); 4.1 Twahara (ritual purity) (3); 4.1.3 Conditions for Swalah (3); 4.2 Wudhu (Ablution) (3); 4.3 Condition for swalah (3); 4.4 Pillars for swalah (4); 5.1.1 Virtues in Islam: kindness to Allah's creatures (2); 5.1.2 Islamic Manners of Dressing (3); 5.1.3 Positive Usage of Media (3); 5.2.1 Prohibitions in Islam: Evils of Begging (2); 5.3.1 Dua (supplication) (2); 6.1 Obligations of Parents to Children (3); 6.2 Obligations of Children to Parents (2); 6.3 Children's Obligations to Other Family Members (3); 7.1 Call to prophethood (3); 7.2 Earliest converts to Islam (4); 7.3 Prophet's (S.A.W) journey to Taif (3)
- Check: read lessons add up to 72 and 1.1 has no count read; the design states no total.

#### Arabic ([design](https://drive.google.com/file/d/1rYeB-zhF68YnNBlozbm9qhwPnPI_i0UF/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Check: sub-strands are not machine-readable; read the design.

#### French ([design](https://drive.google.com/file/d/18qVRdnMqrdBkf6eGuIDdxHfoAwydu-wv/preview))

- Strands: 1.0 Listening and speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (name first, then the design's listed content): 1.1 Phonological awareness; 1.2 Imitative speaking; 1.3 Listening for gist; 1.4 Phonological awareness; 1.5 Listening for gist; 1.6 Imitative speaking; 1.7 Phonological awareness; 1.8 Phonological awareness; 1.9 Imitative speaking; 2.1 Reading aloud; 2.2 Reading for understanding; 2.3 Reading aloud; 2.4 Reading aloud; 2.5 Reading aloud; 2.6 Reading aloud; 2.7 Guided reading; 2.8 Guided reading; 2.9 Guided reading; 3.1 to 3.9 Guided writing
- Check: the design gives no lesson counts in a readable form.

#### German ([design](https://drive.google.com/file/d/1YtlkH6n9skVQqt1g15twi54mx8ZUGlDV/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 Listening for gist (3); 1.2 Listening for gist (3); 1.3 Imitative speaking (3); 1.4 Phonological awareness (3); 1.5 Phonological awareness (3); 1.6 Listening for gist, Imitative speaking (3); 1.7 Phonological awareness, Imitative speaking (3); 1.8 Phonological awareness, Listening for gist (3); 1.9 Listening for gist, Imitative speaking (3); 2.1 Reading Aloud (2); 2.2 Guided reading (2); 2.3 Reading for comprehension (2); 2.4 Reading aloud (2); 2.5 Guided reading (2); 2.6 Reading for Comprehension (2); 2.7 Reading for comprehension (2); 2.8 Guided reading (2); 2.9 Reading aloud (2); 3.1 to 3.9 Guided writing (1 each)
- Check: read lessons add up to 54; the design states no total.

#### Indigenous Language ([design](https://drive.google.com/file/d/1687tUM9DvYbjUIryPMDU2Ve4cF--otB6/preview))

- Sub-strands (suggested lessons): 1.1.1 Attentive Listening (2); 1.2.1 Reading for Information (2); 1.3.1 Handwriting (2); 2.1.1 Listening for Information (2); 2.3.1 Punctuation (2); 3.1.1 Listening for Comprehension (2); 3.2.1 Reading for comprehension (2); 3.3.1 Sequencing Ideas (2); 4.1.1 Self-expression (2); 4.2.1 Extensive Reading (2); 4.3.1 Creative Writing (2); 5.1.1 Expressing Self Creatively (2); 5.2.1 Reading for Information (2); 5.3.1 Writing Sentences (2); 6.1.1 Listening for Information (2); 6.2.1 Reading Fluency: Poetry (2); 6.3.1 Creative Writing (2); 7.1.1 Self-expression (2); 7.2.1 Reading comprehension (2); 7.3.1 Creative writing: Dialogue (2); 8.2.1 Extensive Reading: Advertisements and News (2); 8.3.1 Functional Writing: Filling Forms (2); 9.1.1 Self-expression (2); 9.2.1 Reading Comprehension: Poetry (2); 9.3.1 Functional writing: Instruction charts (2)
- Check: read lessons add up to 50, the design says 60: some sub-strands were missed.

#### Mandarin ([design](https://drive.google.com/file/d/1zOfFS4neSdP_8LguOc1FaGPc5DUy80Oj/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 Phonological Awareness (3); 1.2 Phonological Awareness (3); 1.3 Phonological Awareness (3); 1.4 Imitative Speaking (3); 1.5 Listening for Gist (3); 1.6 Imitative Speaking (3); 1.7 Listening for Gist (3); 1.8 Imitative Speaking (3); 1.9 Listening for Gist (3); 2.1 Reading Aloud (2); 2.2 Guided Reading (2); 2.3 Reading Aloud (2); 2.4 Reading Aloud (2); 2.5 Reading Aloud (2); 2.6 Guided Reading (2); 2.7 Guided Reading (2); 2.8 Reading Aloud (2); 2.9 Reading Aloud (2); 3.1 to 3.9 Guided Writing (1 each)
- Check: read lessons add up to 54, the design says 60: some sub-strands were missed.

### Grade 5 (Upper Primary)

#### English ([design](https://drive.google.com/file/d/1ctDo-PB4W6AKbKV0Lb-1OobOC2-L3_e_/preview))

- Sub-strands (suggested lessons): 1.1.1 Speaking Fluency: pronunciation (3); 1.2.1 Extensive Reading (3); 1.3.1 Word Class: Demonstrative Determiners (2); 1.4.1 Functional Writing: Filling Forms (2); 2.1.1 Pronunciation and Vocabulary (3); 2.2.1 Intensive Reading (3); 2.3.1 Word Class: Collective Nouns/ Reflexive Pronouns (3); 2.4.1 Creative Writing: Open ended Compositions (3); 3.1.1 Pronunciation and Vocabulary (3); 3.3.1 Language Pattern (3); 3.4.1 Mechanics of Writing: Handwriting (3); 4.1.1 Pronunciation and Vocabulary (3); 4.2.1 Intensive Reading: Comprehension (3); 4.3.1 Word Class: Possessive Pronouns (3); 4.4.1 Functional Writing: Friendly Letter (3); 5.1.1 Listening Comprehension (2); 5.2.1 Extensive Reading: Fiction and Non Fiction Materials (3); 5.3.1 Word Class: Adjectives (3); 5.4.1 Creative Writing: Narrative Compositions (3); 6.1.1 Pronunciation and Vocabulary (3); 6.2.1 Intensive Reading Comprehension: Dialogues (3); 6.3.1 Word Class: Determiners: Quantifiers (3); 6.4.1 Creative Writing: Pictorial Composition (3); 7.1.1 Pronunciation and Vocabulary (3); 7.3.1 Tense: Future Time using will/shall (2); 7.4.1 Mechanics of Writing: Punctuation (2); 8.1.1 Pronunciation and Vocabulary (3); 8.2.1 Fluency in Reading (3); 8.3.1 Sentences (3); 8.4.1 Creative Writing (3); 9.3.1 Word Class: Adverbs (3); 9.4.1 Mechanics of Writing: Punctuation Marks (2); 10.1.1 Pronunciation and Vocabulary: Interactive Listening (3); 10.2.1 Intensive Reading (3); 10.3.1 Word Class: Conjunctions (3); 11.1.1 Pronunciation and Vocabulary (3); 11.2.1 Intensive Reading (3); 11.3.1 Use of Interrogatives (3); 11.4.1 Spelling (3); 12.2.1 Intensive Reading (3); 12.3.1 Word Class: Nouns (3); 12.4.1 Functional Writing: Diary (3); 13.1.1 Pronunciation and Vocabulary (3); 13.2.1 Extensive Reading (3); 13.3.1 Word Class: Prepositions (2); 13.4.1 Spelling (3)
- Check: read lessons add up to 131, the design says 150: some sub-strands were missed.

#### Kiswahili ([design](https://drive.google.com/file/d/1aGnwbMdfKkwTBtVOcliEiyge6qAHpHhd/preview))

- Themes: 1.0 MAPISHI; 2.0 HUDUMA YA KWANZA; 3.0 MAPAMBO; 4.0 SAA NA MAJIRA; 5.0 KUKABILIANA NA UMASKINI; 6.0 MAADILI; 7.0 ELIMU YA MAZINGIRA; 8.0 NDEGE WA PORINI; 9.0 MAGONJWA; 10.0 KUDHIBITI ITIKADI ZA KIDINI NA ZA KIJAMII; 11.0 UWEKEZAJI
- Sub-strands (suggested lessons): 1.1.1 Matamshi Bora: Sauti f/v, s/z, l/r na th/dh (2); 1.2.1 Kusoma kwa Ufahamu (2); 1.3.1 Insha ya Wasifu (2); 1.4.1 Aina za nomino: Nomino za Pekee (2); 1.4.2 Aina za nomino: Nomino za kawaida (2); 2.1.1 Maamkuzi na Maagano (2); 2.2.1 Kusoma kwa Kina: Matumizi ya kamusi (3); 2.3.1 Insha ya masimulizi (2); 2.4.1 Aina za nomino: Nomino za Wingi (2); 2.4.2 Aina za Nomino: Vitenzi-jina (2); 2.4.3 Nomino Ambata; 3.1.1 Vitendawili (2); 3.2.1 Kusoma kwa Ufasaha (2); 3.3.1 Kuandika kwa Tarakilishi (2); 3.4.1 Aina za Nomino: Nomino za Makundi (2); 3.4.2 Aina za Nomino: Nomino Ambata (2); 3.4.3 Aina za Nomino: Nomino za dhahania (2); 3.4.4 Uakifishaji; 4.1.1 Maneno ya Heshima na Adabu: Maneno yanayohusiana na udugu (2); 4.2.1 Kusoma kwa Mapana (2); 4.3.1 Baruapepe (2); 4.4.1 Ngeli ya I-ZI (4); 5.1.1 Methali: Methali zinazohusu bidii (2); 5.2.1 Kusoma kwa Ufahamu: Ushairi (2); 5.3.1 Insha za Maelezo; 5.4.1 Ngeli ya U-ZI (4); 6.1.1 Ushairi (2); 6.2.1 Kusoma kwa Kina: Makala ya kujichagulia (2); 6.3.1 Insha za Masimulizi (2); 6.4.1 Ngeli ya U-YA (4); 7.1.1 Nahau: Nahau za usafi na mazingira (2); 7.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (3); 7.3.1 Insha ya Maelezo (2); 7.4.1 Ngeli ya KU-KU (4); 8.1.1 Visawe (2); 8.2.1 Kusoma kwa Ufahamu: Mchezo wa kuigiza (3); 8.3.1 Insha za masimulizi (2); 8.4.1 Mnyambuliko wa Vitenzi; 9.1.1 Mazungumzo ya Kimuktadha: Matumizi ya lugha rasmi (2); 9.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (3); 9.3.1 Insha ya Maelezo (2); 9.4.1 Vinyume vya Vitenzi (2); 10.1.1 Tashbihi (2); 10.2.1 Matini ya Kidijitali (2); 10.3.1 Insha ya Masimulizi (2); 10.4.1 Nyakati na Hali (2); 11.1.1 Masimulizi (2); 11.2.1 Kusoma kwa Ufasaha (2); 11.3.1 Baruapepe (2); 11.4.1 Ukanushaji: Viambishi vya wakati li, na na ta (2); 11.4.2 Ukubwa na Udogo wa Nomino (2); 11.4.3 Ukubwa na Udogo wa Nomino (2)
- Check: read lessons add up to 108, the design says 120: some lesson counts were not read.

#### Mathematics ([design](https://drive.google.com/file/d/1ShOUex4qEQosDCvkKdaXIRvteOILPHTP/preview))

- Strands: 1.0 Numbers; 2.0 Measurement; 3.0 Geometry; 4.0 Data Handling
- Sub-strands (suggested lessons): 1.1 Whole Numbers (20); 1.2 Addition (6); 1.3 Subtraction (6); 1.4 Multiplication (6); 1.5 Division (6); 1.6 Fractions (8); 1.7 Decimals (6); 1.8 Simple Equations (6); 2.1 Length (12); 2.2 Area (6); 2.3 Volume (6); 2.4 Capacity (12); 2.5 Mass (12); 2.6 Time (8); 2.7 Money (8); 3.1 Lines (4); 3.2 Angles (6); 3.3 Three Dimension (3-D) objects; 4.1 Data Representation (6)
- Check: read lessons add up to 144, the design says 150: the count for 3.3 was not read (6 if the total holds).

#### Science and Technology ([design](https://drive.google.com/file/d/1CituzlfluxqVvjExx7xHiV_j_ZDXwpja/preview))

- Strands: 1.0 Living Things and their Environment; 2.0 Matter; 3.0 Force and Energy
- Sub-strands (suggested lessons): 1.1 Classification of Plants (14); 1.2 The Human Breathing System (16); 1.3 read as "The Human Breathing system" again (18): check the design; 2.1 Mixtures (14); 2.2 Water Pollution (18); 3.1 Floating and Sinking (14); 3.2 Sound Energy (14); 3.3 Heat transfer (12)
- Check: lessons add up to the design's total of 120.

#### Agriculture ([design](https://drive.google.com/file/d/1jlMN272UeRa-FbyB5es488O5jI9llekn/preview))

- Strands: 1.0 Conservation of Resources; 2.0 Food Production Processes; 3.0 Hygiene Practices; 4.0 Production Techniques
- Sub-strands (suggested lessons): 1.1 Soil Conservation (8); 1.2 Water Conservation (9); 1.3 Conserving Wild Animals (6); 2.1 Growing Vegetables (9); 2.2 Uses of Domestic Animals (8); 2.3 Preservation of Cereals and Pulses (10); 2.4 Food Nutrients (10); 2.5 Cooking Food (9); 3.1 Good Grooming Practices (7); 3.2 Home Hygiene (9); 3.3 Laundering Cotton Items (10); 4.1 Repairing Garments (11); 4.2 Constructing Innovative Gardens (14)
- Check: lessons add up to the design's total of 120.

#### Social Studies ([design](https://drive.google.com/file/d/1uOCVkljUKcfMkRs1gwAbDZMj_p9cjbut/preview))

- Strands: 1.0 Natural and Historic Built Environments; 2.0 People and Social Organisations; 3.0 Resources and Economic Activities; 4.0 Political Systems; 5.0 Governance
- Sub-strands (suggested lessons): 1.1 Elements of a Map (4); 1.2 Location, Position and Size of Kenya (4); 1.3 Main Physical Features in Kenya (3); 1.4 Weather and Climate (4); 1.5 The Built Environments (4); 2.1 Language Groups in Kenya (5); 2.2 Population distribution in Kenya (4); 2.3 African Traditional Education (4); 2.4 School administration (4); 3.1 Resources in Kenya (4); 3.2 Mining in Kenya (3); 3.3 Fishing in Kenya (4); 3.4 Wildlife and Tourism in Kenya (5); 3.5 Development of Transport (5); 4.1 Traditional Leaders in Kenya (3); 4.2 Early forms of Government in Kenya (5); 4.3 Citizenship in Kenya (4); 4.4 National Government (4); 5.1 National Unity in Kenya (3); 5.2 Human Rights (2); 5.3 Democracy in Society (2)
- Check: read lessons add up to 80, the design says 90: some sub-strands were missed.

#### Creative Arts ([design](https://drive.google.com/file/d/1euaxMgHyMqSm4qVSzOeJ_-9LXYgj6jyS/preview))

- Strands: 1.0 Creating and Executing; 2.0 Performing and Displaying; 3.0 Appreciation in Creative Arts
- Sub-strands (suggested lessons): 1.1 Wind Musical instruments (Drawing) (15); 1.2 Football (18); 1.3 Rhythm (15); 1.4 Painting and Mosaic (12); 1.5 Melody (15); 1.6 Rounders (16); 2.1 Athletics (16); 2.2 Fabric Decoration (10); 2.3 Kenyan Folk Dance (10); 2.4 Puppetry (8); 2.5 Descant Recorder (15); 2.6 Swimming (15); 3.1 Analysis of Creative Arts works (15)
- Check: lessons add up to the design's total of 180.

#### Christian Religious Education ([design](https://drive.google.com/file/d/1unhtcU1tzdsPceoadKCovjFIkPTF1wP4/preview))

- Strands: 1.0 Creation; 2.0 The Bible; 3.0 The Life of Jesus Christ; 4.0 The Church; 5.0 Christian Living
- Sub-strands (suggested lessons): 1.1 My purpose: Talents and abilities (3); 1.2 Work (3); 1.3 The Fall of Man (3); 1.4 Family Unity (3); 2.1 The Bible as a Guide (3); 2.2 Peter and John in the Temple (3); 2.3 King Solomon the wise ruler (3); 2.4 Noah and his sons (3); 2.5 A hand writes on the wall (3); 2.6 Mount Carmel Contest (3); 2.7 The Birth of Moses (3); 2.8 The call of Moses (3); 3.1 John the Baptist (3); 3.2 The Baptism of Jesus Christ (3); 3.3 Calming the Storm (3); 3.4 Feeding the four thousand (3); 3.5 Healing the Paralysed Man (3); 3.6 Parable of the Lost Sheep (3); 3.7 Sermon on the Mount (3); 3.8 The Rich Young Man (3); 3.9 A friend at Midnight (3); 4.1 The Early Church (3); 4.2 The Lord's Supper (3); 4.3 The Holy Spirit (3); 4.4 Peter's miraculous rescue (3); 5.1 Friendship formation (3); 5.2 Human Sexuality (3); 5.3 Sanctity of Life (3); 5.4 Alcohol, Drugs and Substance Abuse (3); 5.5 Social Media (3)
- Check: lessons add up to the design's total of 90.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/1O7MWGBaA5Iwl5HKmKrEw6XmI-qzFgU1c/preview))

- Strands: 1.0 Creation; 2.0 Enlightened Beings; 3.0 Scriptures; 4.0 Worship; 5.0 and 6.0 not read; 7.0 Principles of Dharma; 8.0 Utsav (Social festivals)
- Sub-strands (suggested lessons): 1.1 Care for Creation (8); 1.2 Medicinal Plants and trees (8); 2.1 Enlightened Beings and Social Welfare (8); 3.1 Scriptural Stories and Family Values (8); 4.1 Importance of Features in Jain Derasar and Sikh Gurdwara (10); 4.2 Places of Worship (8); 5.1 Friendship and keeping promises (8); 6.1 Physical Aspect of Yoga (8); 6.2 Communal Aspect of Yoga (8); 7.1 Virtues for Righteousness According to Jain and Sikh faiths based on Moral Stories (8); 8.1 Utsav (8)
- Check: lessons add up to the design's total of 90.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/10RolK-hE8ylrhuNbq3fN6ZnPlgNM_VuB/preview))

- Strands: 1.0 Qur'an; 2.0 Hadith; 3.0 Pillars of Iman; 4.0 Devotional Acts; 5.0 and 6.0 not read; 7.0 History of Islam
- Sub-strands (suggested lessons): 1.1 Selected Chapters (Surah) (16); 2.1 Hadith on good Behaviour (3); 2.2 Hadith on Greetings (3); 2.3 Hadith on Knowledge (3); 2.4 Hadith on Gratitude (3); 3.1 Belief in Allah (5); 3.2.1 Characteristics of angels (3); 3.3.1 Qualities of Prophets (3); 3.3.2 Miracles of Prophets; 4.1 Nullifiers of Swalah (2); 4.2 Taraweeh and Witr (2); 4.3 Swadaqah (Charity) (3); 4.4.1 Nullifiers of Saum (fasting); 5.1 Virtues: Generosity (2); 5.2 Effects of Social Media (3); 5.3 Prohibitions in Islam: Evils of Gambling (2); 5.4 Dua (Supplication): Dua on Increase in Knowledge (2); 6.1 Etiquette of Islamic Wedding Celebrations (3); 6.2 Rights of Neighbours (3); 6.3 Islamic Rules on Buying and Selling (3); 7.1 Al-Isra wal Miraj (3); 7.2 Pledges of Aqabah (3); 7.3 Hijra to Madina (3); 7.4 Constitution of Madina (3); 7.5 read as "Constitution of Madina" again (3): check the design
- Check: read lessons add up to 79, the design says 90: some lesson counts were not read.

#### Arabic ([design](https://drive.google.com/file/d/12KOvt5WY9acj1wMbNox_dGYIKLY1eg-G/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Check: sub-strands are not machine-readable; read the design.

#### French ([design](https://drive.google.com/file/d/1nM2fBafwuozVi1LsceBT54HIcya9KEuP/preview))

- Strands: 1.0 Listening and speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (skill named first in each): 1.1 Phonological awareness; 1.2 to 1.7 and 1.9 Imitative speaking; 1.8 Phonological awareness; 2.1, 2.2 and 2.4 Reading aloud; 2.3, 2.5, 2.7, 2.8 and 2.9 Guided reading (2.6 not read); 3.1 and 3.4 to 3.9 Guided writing (3.2 and 3.3 not read)
- Check: the design gives no lesson counts in a readable form.

#### German ([design](https://drive.google.com/file/d/1w0-eB6lY90dYvmfn-g5dAK2vGvghkGeC/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.2 Imitative speaking (3); 1.3 Listening for gist (3); 1.5 Listening for gist (3); 1.7 Imitative speaking (3); 1.8 Imitative speaking (3); 1.9 Listening for gist (3); 2.3 Reading Comprehension (2); 2.4 Reading aloud (2); 2.5 Reading aloud (2); 2.6 Guided Reading (2); 2.7 Reading Aloud (2); 2.8 Guided Reading (2); 2.9 Reading aloud (2); 3.1 to 3.9 Guided writing (1 each)
- Check: read lessons add up to 41 and 1.1, 1.4, 1.6, 2.1 and 2.2 were not read; the design states no total.

#### Indigenous Language ([design](https://drive.google.com/file/d/1PGfkAZOvmQxvE76gxDRReZDl5YFMfcXr/preview))

- Sub-strands (suggested lessons): 1.1.1 Attentive Listening: Poetry (2); 1.2.1 Reading for Information (2); 1.3.1 Handwriting: Neatness and Legibility (2); 2.1.1 Listening for Information (2); 2.2.1 Reading Fluency (2); 2.3.1 Punctuation (2); 3.1.1 Listening for Comprehension (2); 3.2.1 Reading for Information (2); 3.3.1 Sequencing Ideas (2); 4.1.1 Fluency: Pronunciation (2); 4.2.1 Extensive Reading: Dialogue (2); 4.3.1 Creative Writing: Story (2); 5.1.1 Expressing Self Creatively (2); 5.2.1 Reading for Information: News and Adverts (2); 6.1.1 Listening for Information (2); 6.2.1 Reading Comprehension (2); 6.3.1 Creative Writing (2); 7.1.1 Conversational Skills (2); 7.2.1 Reading Comprehension (2); 7.3.1 Creative Writing: Poetry (2); 8.1.1 Public Speaking (2); 8.2.1 Extensive Reading: Narratives (2); 8.3.1 Functional Writing: Friendly Letter (2); 9.1.1 Language Strategies on Daily Experiences (2); 9.2.1 Reading Comprehension (2); 9.3.1 Functional Writing: Recipe (2)
- Check: read lessons add up to 52, the design says 60: some sub-strands were missed.

#### Mandarin ([design](https://drive.google.com/file/d/1tpuL_OmDaPJ-54-hRqb8OLLMdZ1jV_4q/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 to 1.3 Phonological Awareness (3 each); 1.4 to 1.6 Imitative Speaking (3 each); 1.7 to 1.9 Listening for Gist (3 each); 2.1 to 2.4 Reading Aloud (2 each); 2.5 to 2.8 Guided Reading (2 each); 2.9 Reading Aloud (2); 3.1 to 3.9 Guided Writing (1 each)
- Check: read lessons add up to 54, the design says 60: some sub-strands were missed.

### Grade 6 (Upper Primary)

#### English ([design](https://drive.google.com/file/d/1QR9nW3baakrHLIIpv-9UfQyMbOoDTcDX/preview))

- Sub-strands (suggested lessons): 1.1.1 Pronunciation and Listening (3); 1.2.1 Extensive Reading (3); 1.3.1 Word Classes (3); 1.4.1 Guided Writing (3); 2.1.1 Pronunciation and Listening Comprehension (3); 2.2.1 Intensive Reading (3); 2.3.1 Word Classes (3); 2.4.1 Creative Writing (3); 3.1.1 Pronunciation and Vocabulary (3); 3.2.1 Intensive Reading (3); 3.3.1 Correlative Conjunctions (3); 3.4.1 Mechanics of Writing (3); 4.1.1 Pronunciation and Vocabulary (3); 4.2.1 Intensive Reading (3); 4.3.1 Word Classes (3); 4.4.1 Functional Writing (3); 5.1.1 Pronunciation and Vocabulary (3); 5.2.1 Extensive Reading (2); 5.3.1 Adjectives (3); 5.4.1 Creative Writing (3); 6.1.1 Pronunciation and Vocabulary (3); 6.2.1 Intensive Reading (3); 6.3.1 Phrasal Quantifiers (3); 6.4.1 Creative Writing (3); 7.1.1 Pronunciation and Interactive Listening (3); 7.2.1 Extensive Reading (2); 7.3.1 Tense (3); 7.4.1 Mechanics of writing (3); 8.1.1 Pronunciation and Vocabulary (3); 8.2.1 Fluency (3); 8.3.1 Sentence Patterns (3); 8.4.1 Creative Writing (3); 9.1.1 Pronunciation and Speaking: Fluency (3); 9.2.1 Intensive Reading: Fictional and Non-fictional (3); 9.3.1 Adverbs (2); 9.4.1 Mechanics of writing (3); 10.1.1 Pronunciation and Vocabulary: Interactive Listening (3); 10.2.1 Intensive Reading (3); 10.3.1 Conjunctions (3); 10.4.1 Creative Writing (2); 11.1.1 Pronunciation and Vocabulary (3); 11.2.1 Intensive Reading: Digital Stories (3); 11.3.1 Interrogatives (3); 11.4.1 Mechanics of writing (2); 12.1.1 Pronunciation and Vocabulary (3); 12.2.1 Intensive Reading (3); 12.3.1 Question Tags (3); 12.4.1 Functional Writing (3); 13.1.1 Pronunciation and Intensive Listening (3); 13.2.1 Extensive Reading (2); 13.3.1 Word Classes (3); 13.4.1 Mechanics of writing (3)
- Check: lessons add up to the design's total of 150.

#### Kiswahili ([design](https://drive.google.com/file/d/1p4DSwvmGPzn3ZHCZhRTN88Zvju3XtgYf/preview))

- Themes: 1.0 VIUNGO VYA MWILI VYA NDANI; 2.0 MICHEZO; 3.0 MAHUSIANO; 4.0 MISIMU; 5.0 MSHIKAMANO WA KITAIFA; 6.0 USAWA WA KIJINSIA; 7.0 MAJANGA NA JINSI YA KUYAZUIA; 8.0 WANYAMA WA MAJINI; 9.0 AFYA YA AKILI; 10.0 KUKABILIANA NA UGAIDI; 11.0 USHURU
- Sub-strands (suggested lessons): 1.1.1 Matamshi Bora: d/nd, ch/sh, j/nj na g/ng (2); 1.2.1 Kusoma kwa Ufahamu (2); 1.3.1 Insha ya Wasifu (2); 1.4.1 Vivumishi vya Sifa (2); 1.4.2 Vivumishi Viashiria (2); 1.4.3 Vivumishi Vimilikishi (2); 2.1.1 Maamkuzi na Maagano (2); 2.2.1 Kusoma kwa Kina (3); 2.3.1 Insha za Masimulizi (2); 2.4.1 Vivumishi vya Idadi (2); 2.4.2 Vivumishi Viulizi (2); 2.4.3 Kivumishi Kielezi; 3.1.1 Matamshi Bora: sauti k/g, ch/j (2); 3.2.1 Kusoma kwa Ufasaha (2); 3.3.1 Kuandika kwa Tarakilishi (2); 3.4.1 Viwakilishi vya Nafsi (2); 3.4.2 Viwakilishi Viashiria (2); 3.4.3 Viwakilishi vya Idadi (2); 3.4.4 Uakifishaji (2); 4.1.1 Heshima, Adabu na Vyeo (2); 4.2.1 Kusoma kwa Mapana (2); 4.3.1 Barua Rasmi (2); 4.4.1 Ngeli ya YA-YA (3); 5.1.1 Methali; 5.2.1 Kusoma kwa Ufahamu (2); 5.3.1 Insha za Maelezo (2); 5.4.1 Ngeli ya U-U (3); 6.1.1 Matamshi Bora (2); 6.2.1 Kusoma kwa Kina (2); 6.3.1 Insha ya Wasifu (2); 6.4.1 Ngeli ya I-I (4); 7.1.1 Nahau (2); 7.2.1 Kusoma kwa Mapana (2); 7.3.1 Insha za Maelezo (2); 7.4.1 Ngeli ya PA-KU-MU (3); 8.1.1 Visawe (2); 8.2.1 Kusoma kwa Ufahamu (3); 8.3.1 Insha za Masimulizi (2); 8.4.1 Mnyambuliko wa Vitenzi (3); 9.1.1 Mazungumzo ya Kimuktadha (2); 9.2.1 Kusoma kwa Mapana (3); 9.3.1 Insha za Maelezo (2); 9.4.1 Vinyume vya Vivumishi (2); 10.1.1 Sitiari za Tabia (2); 10.2.1 Kusoma kwa Mapana (2); 10.3.1 Insha za Masimulizi (2); 10.4.1 Hali ya Masharti: -nge-/-ngali- na -ki- (3); 11.1.1 Kujieleza kwa Ufasaha (2); 11.2.1 Kusoma kwa Ufasaha (2); 11.3.1 Barua Rasmi (2); 11.4.1 Ukanushaji wa Maneno (2); 11.4.2 Ukubwa na Udogo wa Nomino (2); 11.4.3 Ukubwa na Udogo wa Nomino (2)
- Check: read lessons add up to 112, the design says 120: some lesson counts were not read.

#### Mathematics ([design](https://drive.google.com/file/d/1ki1N1YnslIpZomG-0IoYogkzek7CKx0j/preview))

- Strands: 1.0 Numbers; 2.0 Measurement; 3.0 Geometry; 4.0 Data Handling
- Sub-strands (suggested lessons): 1.1 Whole Numbers (20); 1.2 Multiplication (6); 1.3 Division (6); 1.4 Fractions (12); 1.5 Decimals (12); 1.6 Inequalities (8); 2.1 Length (14); 2.2 Area (6); 2.3 Capacity (6); 2.4 Mass (14); 2.5 Time (10); 2.6 Money (8); 3.1 Lines (6); 3.2 Angles (6); 4.1 Bar Graphs (10)
- Check: read lessons add up to 144, the design says 150: some sub-strands were missed.

#### Science and Technology ([design](https://drive.google.com/file/d/1Cqoxx-afRo1d3DdjdCY8l5STD1lXJhJI/preview))

- Strands: 1.0 Living things and their Environment; 2.0 Matter; 3.0 Force and energy
- Sub-strands (suggested lessons): 1.1 Fungi (12); 1.2 Invertebrates (14); 1.3 Human circulatory system (16); 2.1 Change of State (18); 2.2 Composition of Air (16); 3.1 Light (16); 3.2 Levers as simple machines (14); 3.3 Slopes as simple machines (14)
- Check: lessons add up to the design's total of 120.

#### Agriculture ([design](https://drive.google.com/file/d/18PxeRHiqXx4I3uj71kxqspQn8za43YLO/preview))

- Strands: 1.0 Conservation of Resources; 2.0 Food Production Processes; 3.0 Hygiene Practices; 4.0 Production Techniques
- Sub-strands (suggested lessons): 1.1 Controlling Soil Erosion (11); 1.2 Conserving Water (11); 1.3 Conserving Wild Animals (10); 2.1 Rearing Small Domestic Animals (12); 2.2 Preserving Crop Products (11); 2.3 Cooking Food (13); 3.1 Good Grooming (9); 3.2 Laundry: Stain Removal (12); 4.1 Crocheting of Personal Protective Equipment (16); 4.2 Constructing Moist Bed Garden (15)
- Check: lessons add up to the design's total of 120.

#### Social Studies ([design](https://drive.google.com/file/d/1H1QZ6wgFPsEL6S4A7dFdjukr2jEG8sS2/preview))

- Strands: 1.0 Natural and the Built Environments; 2.0 People and Social Organisation; 3.0 Resources and Economic Activities in Eastern Africa; 4.0 Political Systems; 5.0 Governance
- Sub-strands (suggested lessons): 1.1 Position and Size of Countries in Eastern Africa (3); 1.2 Main physical features in Eastern Africa (4); 1.3 Climatic regions in Eastern Africa (5); 1.4 Vegetation in Eastern Africa (4); 1.5 Historic Built Environments (4); 2.1 Language groups in Eastern Africa (5); 2.2 Population distribution in Eastern Africa (3); 2.3 Culture and Social Organisation (4); 2.4 School and Community (3); 3.1 Beef Farming (4); 3.2 Fishing in Eastern Africa (5); 3.4 Transport in Eastern Africa (4); 3.5 Communication in Eastern Africa (4); 3.6 Mining in Eastern Africa: soda ash in Kenya, gold in Tanzania, limestone in Uganda (5); 4.1 Traditional forms of Government (5); 4.2 Regional co-operations (4); 4.3 Citizenship (4); 4.4 Human rights (4); 5.1 Peace and Conflict Resolution (4); 5.2 Government Revenue and Expenditure (4); 5.3 The Preamble of the Constitution of Kenya (3)
- Check: read lessons add up to 85, the design says 90: sub-strand 3.3 was not read.

#### Creative Arts ([design](https://drive.google.com/file/d/1ar14Jn_EMuxsqbJ_evfZCNoHg66r4Fvv/preview))

- Strands: 1.0 Creating and Executing; 2.0 Performing and Displaying; 3.0 Appreciation in Creative Arts
- Sub-strands (suggested lessons): 1.1 String Musical Instruments and Drawing (15); 1.2 Painting and Collage (15); 1.3 Volleyball (15); 1.4 Rhythm and Pattern Making (18); 1.5 Weaving (10); 1.6 Gymnastics (12); 1.7 Melody (12); 2.1 Athletics (15); 2.2 Descant Recorder (14); 2.3 Indigenous Kenyan Instrumental Ensembles (12); 2.4 Indigenous Kenyan Craft: Pottery (12); 2.5 Swimming (15); 3.1 Analysis of Creative Arts works (15)
- Check: lessons add up to the design's total of 180.

#### Christian Religious Education ([design](https://drive.google.com/file/d/11IpqIrMdTmPcoFRKhELKaUliB3IQw6oP/preview))

- Strands: 1.0 Creation; 2.0 The Bible; 3.0 The Life of Jesus Christ; 4.0 The Church; 5.0 Christian Living Today
- Sub-strands (suggested lessons): 1.1 My Purpose (5); 1.2 Marriage and Family (4); 1.3 Leisure (4); 2.1 The Inspired Word of God (4); 2.2 The Ten Commandments (4); 2.3 Samson defeats the Philistines (4); 2.4 Faith in God (Elisha) (4); 2.5 Jacob Wrestles an Angel (5); 3.1 The call of the Disciples (5); 3.2 The Temptations of Jesus Christ (5); 3.3 Healing the Roman Officer's Servant (4); 3.4 Miracle of Healing (4); 3.5 Raising Lazarus from the Dead (4); 3.6 The Hidden Treasure (5); 3.7 The Rich man and Lazarus (4); 4.1 The Apostles' Creed (4); 4.2 Standing Firm in Faith (4); 4.3 Church Unity (5); 5.1 Friendship Formation (6); 5.2 Human Sexuality (7); 5.3 Sanctity of Life (4); 5.4 Alcohol, Drugs and Substance Abuse (4)
- Check: read lessons add up to 99, the design says 90: some counts were misread.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/1DkJ_S-CX54BWOBbunQNSvL4htQkXHdcz/preview))

- Strands: 1.0 Creation; 2.0 Manifestations of Paramatma; 3.0 Scriptures; 4.0 Worship; 5.0 Sadachaar (Social Ethics); 6.0 Yoga (Holistic Wellness); 7.0 Principles of Dharma; 8.0 Utsav (Social festivals)
- Sub-strands (suggested lessons): 1.1 Creation as per Buddh and Sikh faiths (8); 1.2 Gifts of Nature (8); 2.1 Enlightened Beings and Social Welfare (8); 3.1 Scriptures and Moral Values (8); 4.1 Basic chants and mantras in Buddh faith (8); 4.2 Buddhist Vihaars in Africa (8); 5.1 Managing Resources (9); 6.1 Asanas (8); 6.2 Communal aspects of Yoga (9); 7.1 Virtues and Principles of Dharma in Buddhist faith (8); 8.1 Utsavs from other faiths (8)
- Check: lessons add up to the design's total of 90.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/1EXqXIKZMzOu7GYtgNS6XB_Aoyv7Isncs/preview))

- Strands: 1.0 Qur'an; 2.0 Hadith; 3.0 Pillars of Iman; 4.0 Devotional Acts; 5.0 Akhlaq; 6.0 Muamalat; 7.0 History of Islam
- Sub-strands (suggested lessons): 1.1 Selected Chapters (Surah) (12); 2.1 Hadith on Purity of Actions (3); 2.2 Hadith on dressing (3); 2.3 Hadith on planting (3); 2.4 Hadith on responsible use of human capabilities and resources (3); 3.1 Stories of prophets Ibrahim and Yusuf (A.S.) (8); 3.2 Taqwa (God consciousness) (2); 3.3 Tawakul (Reliance on Allah) (2); 4.1 Twaharah (Purity) (6); 4.2 Zakat (3); 4.3 Saum (4); 4.4 Hajj (3); 5.1 Virtues: work as a form of ibadah (2); 5.2 Adalah (Justice) (2); 5.3 Prohibitions in Islam: Intoxicants (3); 5.4 Israf (extravagance) (2); 5.5 Dua: supplication when travelling (2); 6.1 Fair Treatment of Workers (3); 6.2 Relationship with people of other faiths (3); 6.3 Corruption (4); 7.1 The Battles of Badr and Uhud (4); 7.2 The Treaty of Hudaibiya (3); 7.3 Conquest of Makkah (7); 7.4 Farewell Pilgrimage (3)
- Check: lessons add up to the design's total of 90.

#### Arabic ([design](https://drive.google.com/file/d/1o9VR546EOuq70ULiLGmN1FJzYX6ylbOP/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Check: sub-strands are not machine-readable; read the design.

#### French ([design](https://drive.google.com/file/d/1JNkK1WNt85B6lxbHFBI4_TaLdDBZNyz4/preview))

- Strands: 1.0 Listening and speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (skill named first in each): 1.1 and 1.7 Oral expression; 1.2, 1.4, 1.5 and 1.8 Active listening; 1.3 Interactive listening; 1.6 and 1.9 Interactive speaking; 2.1, 2.2, 2.5, 2.8 and 2.9 Guided reading; 2.3, 2.4, 2.6 and 2.7 Reading aloud; 3.1, 3.4 and 3.6 to 3.9 Guided writing (3.2, 3.3 and 3.5 not read)
- Check: the design gives no lesson counts in a readable form.

#### German ([design](https://drive.google.com/file/d/1r5mCofdUnDCDRh_PZS16bpgpm0GEF_p3/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 Selective Listening, Imitative speaking (3); 1.2 Listening for gist (3); 1.4 Selective Listening, Imitative speaking (3); 1.6 Listening for information (3); 1.7 Interactive speaking (3); 1.8 Oral expressions (3); 1.9 Interactive speaking (3); 2.3 Reading aloud (2); 2.5 Reading aloud (2); 2.8 Reading aloud (2); 3.1 Functional writing (1); 3.2 Functional writing (1); 3.4 Creative writing (1); 3.6 Functional writing (1); 3.7 Creative writing (1); 3.8 Functional writing (1); 3.9 Guided writing (1)
- Check: read lessons add up to 34 and several sub-strands were not read; the design states no total.

#### Indigenous Language ([design](https://drive.google.com/file/d/1EKntVjIlVnU37rMPP5ya60TVLPGv9Asl/preview))

- Sub-strands (suggested lessons): 1.2.1 Reading for Information: Note Making (2); 1.3.1 Handwriting (2); 2.1.1 Listening for Information: Active and passive voice (2); 2.2.1 Reading Fluency (2); 2.3.1 Mechanics of writing (2); 3.1.1 Listening Comprehension (2); 3.2.1 Reading for Information (2); 3.3.1 Sequencing Ideas (2); 4.1.1 Self-expression: Pronunciation (2); 4.2.1 Reading Comprehension (2); 4.3.1 Creative Writing: Topical Essay (2); 5.1.1 Giving Directions (2); 5.2.1 Reading for Information (2); 5.3.1 Creative Writing: Creative language (2); 6.1.1 Listening for Information: Interrogatives (2); 6.2.1 Reading Fluency (2); 6.3.1 Creative Writing: Poetry (2); 7.1.1 Socialising and Taking Action: Debates and Discussions (2); 7.2.1 Reading Comprehension (2); 7.3.1 Creative Writing: Narrative composition (2); 8.1.1 Expressing Personal Opinions: Direct Object (2); 8.2.1 Reading for Information: Visuals (2); 8.3.1 Functional Writing: Formal Letter (2); 9.1.1 Listening for Information: Instructions (2); 9.2.1 Extensive Reading: Dialogues (2); 9.3.1 Functional Writing: Apology Letter (2)
- Check: read lessons add up to 52, the design says 60: some sub-strands were missed.

#### Mandarin ([design](https://drive.google.com/file/d/1NS6XW6s9aZS5iSxo_52BGj1A2A20T8V2/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 to 1.3 Active Listening (3 each); 1.4 to 1.6 Oral Expression (3 each); 1.7 to 1.9 Interactive Speaking (3 each); 2.1, 2.2, 2.4 and 2.6 Reading Aloud (2 each); 2.3, 2.5, 2.7, 2.8 and 2.9 Guided Reading (2 each); 3.1 to 3.9 Guided Writing (1 each)
- Check: read lessons add up to 54, the design says 60: some sub-strands were missed.

### Grade 7 (Junior School)

#### English ([design](https://drive.google.com/file/d/1HAU_WMYmdmfWmr4kAvZxjcgG0lizPHZv/preview))

- Sub-strands (suggested lessons): 1.1.1 Conversational Skills: Polite Language (2); 1.2.1 Extensive Reading: Independent Reading (2); 1.3.1 Word Classes: Nouns (2); 1.4.1 Intensive Reading: Trickster Narratives (2); 1.5.1 Handwriting: Legibility and Neatness (2); 2.1.1 Oral Presentations: Oral Narratives (2); 2.2.1 Intensive reading: Simple poems (2); 2.3.1 Word Classes: Nouns (2); 2.4.1 Intensive Reading: Class Reader (2); 2.5.1 Mechanics of Writing: Punctuation Marks (2); 3.1.1 Listening for the main idea (2); 3.2.1 Reading: Information and Meaning (2); 3.3.1 Verbs and tense: regular and irregular, as read (2); 3.4.1 Intensive Reading: Poetry (2); 3.5.1 Writing Narrative Paragraphs (2); 4.1.1 Listening Comprehension: Selective Listening (2); 4.2.1 Intensive Reading (2); 4.3.1 Verbs and tense: simple present (2); 4.4.1 Intensive Reading: Class Readers (2); 4.5.1 Paragraphing: Using examples and incidents (2); 5.1.1 Pronunciation: Sounds and Word Stress (2); 5.2.1 Synonyms and Antonyms (2); 5.3.1 Comparative and Superlative Adjectives (2); 5.4.1 Intensive Reading: Oral Narratives (2); 5.5.1 Functional Writing: Friendly Letters (2); 6.1.1 Conversational skills (2); 6.2.1 Reading: Fluency (2); 6.3.1 Word Classes: Adverbs (2); 6.4.1 Oral literature: Songs (2); 6.5.1 Commonly Misspelt Words (2); 7.1.1 Listening Comprehension: Listening for Details (2); 7.2.1 Independent Reading: Visuals (2); 7.3.1 Personal and possessive Pronouns; 7.4.1 Characters in Class Readers (2); 7.5.1 Composition: The Writing Process (2); 8.1.1 Explanatory Narratives; 8.2.1 Main idea from supporting details (2); 8.3.1 Simple Prepositions (2); 8.4.1 Intensive Reading: Poetry (2); 8.5.1 Composition Writing: Self-Assessment (2); 9.1.1 Pronunciation: Consonant and Vowel Sounds (2); 9.2.1 Grade-appropriate fiction materials (2); 9.3.1 Conjunctions (2); 9.4.1 Intensive reading: Class Reader (2); 9.5.1 Creative writing: Narrative compositions (2); 10.1.1 Oral Presentations: Delivering Speeches (2); 10.2.1 Study Skills: Note Making (2); 10.3.1 Determiners (2); 10.4.1 Characters and their traits (2); 10.5.1 Functional Writing: Packing and Shopping lists (2); 11.1.1 Interviews (2); 11.2.1 Extensive Reading: Non-Fiction materials (2); 11.3.1 Formation of Adjectives; 11.4.1 Intensive reading: Dilemma Narratives (2); 11.5.1 Spelling antonyms, synonyms, and numbers (2); 12.1.1 Listening: Views and Opinions (2); 12.2.1 Intensive Reading: Comprehension (2); 12.3.1 Phrasal Verbs (2); 12.4.1 Class Reader: Main Ideas (2); 12.5.1 The Writing Process: Dialogues (2); 13.1.1 Listening Comprehension: Extensive Listening (2); 13.2.1 Intensive Reading: Comprehension Strategies (2); 13.3.1 Sentences: Simple Sentences (2); 13.4.1 Oral Literature: Praise Songs (2); 13.5.1 Creative Writing: Narrative Composition (2); 14.1.1 Consonant Sounds and Intonation (2); 14.2.1 Study Skills: Summarising (2); 14.3.1 Subject-Verb Agreement (2); 14.4.1 Features of style: Identification (2); 14.5.1 Descriptive writing; 15.1.1 Oral Reports (2); 15.2.1 Reading Fluency (2); 15.3.1 Affirmative and Negative Sentences (2); 15.4.1 Poetry (2); 15.5.1 Functional Writing: Notices and Posters (2)
- Check: read lessons add up to 142 with a few counts not read; 75 sub-strands at 2 lessons each would be 150, the Junior English allocation (5 a week).

#### Kiswahili ([design](https://drive.google.com/file/d/1pZ3Q6EwKhyBSfpmbYCjF8yTDrJifUrJJ/preview))

- Themes: 1.0 USAFI WA KIBINAFSI; 2.0 LISHE BORA; 3.0 UHURU WA WANYAMA; 4.0 AINA ZA MALIASILI; 5.0 UNYANYASAJI WA KIJINSIA; 6.0 USALAMA SHULENI; 7.0 KUHUDUMIA JAMII SHULENI; 8.0 ULAGUZI WA BINADAMU; 9.0 MATUMIZI YA VIFAA VYA KIDIJITALI KATIKA MAWASILIANO; 10.0 KUJITHAMINI; 11.0 MAJUKUMU YA WATOTO; 12.0 MAGONJWA AMBUKIZI; 13.0 UTATUZI WA MIZOZO; 14.0 MATUMIZI YA PESA; 15.0 MAADILI YA MTU BINAFSI
- Sub-strands (suggested lessons): 1.1.1 Kusikiliza na Kujibu Mazungumzo (2); 1.2.1 Kusoma kwa Ufahamu: Kifungu cha simulizi (2); 2.1.1 Kusikiliza kwa Kina: Sauti /dh/ na /th/ (2); 2.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (2); 2.3.1 Barua ya Kirafiki ya Kutoa Mwaliko (2); 3.3.1 Insha za Kubuni (2); 4.2.1 Kusoma kwa Ufasaha (2); 4.3.1 Insha za Kubuni: Masimulizi (2); 5.2.1 Kusoma kwa Ufahamu (2); 5.3.1 Insha ya Maelekezo (2); 6.1.1 Kusikiliza kwa Kufasiri (2); 6.3.1 Insha za Kubuni: Picha (2); 7.1.1 Kusikiliza kwa Ufahamu (2); 7.2.1 Ufupisho (2); 7.3.1 Insha za Kubuni: Maelezo (2); 7.4.1 Vitenzi Vishirikishi (2); 8.1.1 Kuzungumza ili Kupasha Habari (2); 9.1.1 Kusikiliza kwa Kina: Sauti /d/ na /nd/ (2); 9.2.1 Kusoma kwa Ufahamu: Kifungu cha kushawishi (2); 9.3.1 Insha za Kubuni: Masimulizi (2); 10.2.1 Kusoma kwa Kina: Novela, Wahusika (2); 10.3.1 Barua Rasmi ya Kuomba Msamaha (2); 11.1.1 Kuzungumza kwa Kuambatanisha na Vitendo/Ishara (2); 11.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (2); 11.3.1 Insha za Kubuni: Maelezo (2); 12.1.1 Kusikiliza kwa Makini (2); 12.2.1 Kusoma kwa Ufasaha (2); 12.3.1 Hotuba ya Kupasha Habari (2); 13.1.1 Wahusika katika Nyimbo (2); 13.2.1 Kusoma kwa Kina: Novela, Mbinu za Lugha (2); 13.3.1 Insha za Kubuni: Maelezo (2); 14.1.1 Lugha katika Nyimbo (2); 14.2.1 Kusoma kwa Ufahamu: Kifungu cha mjadala (2); 14.3.1 Insha ya Maelekezo (2); 14.4.1 Ukubwa wa Nomino (2); 15.1.1 Kusikiliza Habari na Kujibu (2); 15.2.1 Ufupisho (2); 15.3.1 Kuandika Kidijitali: Baruapepe (2); 15.4.1 Usemi Halisi na Usemi wa Taarifa (2)
- Check: read lessons add up to 78, the design says 120: about a third of the sub-strands were missed.

#### Mathematics ([design](https://drive.google.com/file/d/12Vb6W1_Vzn9BEH2MsM2WmUwWL5OKoucK/preview))

- Strands: 1.0 Numbers; 2.0 Algebra; 3.0 Measurements; 4.0 Geometry; 5.0 Data Handling and Probability
- Sub-strands (suggested lessons): 1.1 Whole Numbers (20); 1.2 Factors (7); 1.3 Fractions (9); 1.4 Decimals (6); 1.5 Squares and Square Roots (5); 2.1 Algebraic Expressions (5); 2.2 Linear Equations (6); 2.3 Linear Inequalities (8); 3.1 Pythagorean Relationship (4); 3.2 Length (6); 3.3 Area (8); 3.4 Volume and Capacity (8); 3.5 Time, Distance, and Speed (8); 3.6 Temperature (6); 3.7 Money (14); 4.1 Angles (8); 4.2 Geometrical Constructions (12); 5.1 Data Handling (10)
- Check: lessons add up to the design's total of 150.

#### Integrated Science ([design](https://drive.google.com/file/d/1jbicj1qkLFEV_ZXwO8Kmlw7KzGhZD2ri/preview))

- Strands: 1.0 Scientific Investigation; 2.0 Mixtures, Elements and Compounds; 3.0 Living things and the Environment; 4.0 Force and Energy
- Sub-strands (suggested lessons): 1.1 Introduction to Integrated Science (12); 1.2 Laboratory Safety (14); 1.3 Laboratory apparatus and instruments (16); 2.1 Mixtures (18); 2.2 Acids, Bases and Indicators (22); 3.1 Human Reproductive System (16); 3.2 Human Excretory System (18); 4.1 Electrical Energy (18); 4.2 Magnetism (16)
- Check: lessons add up to the design's total of 150.

#### Social Studies ([design](https://drive.google.com/file/d/1nr9z0Z11ue76h2odpYQJNeUU4jFJWbbB/preview))

- Strands: 1.0 Social Studies and Personal Development; 2.0 People and Relationships; 3.0 Community Service-Learning; 4.0 Natural and Historic Built Environments; 5.0 Political Development and Governance
- Sub-strands (suggested lessons): 1.1 Self-Exploration (6); 1.2 Entrepreneurial Opportunities in Social Studies (5); 2.1 Human Origin (4); 2.2 Early Civilisation (4); 2.3 Slavery and Servitude (5); 2.4 Developments in Medium of trade (4); 2.5 Diversity and interpersonal relationships (5); 2.6 Peaceful Coexistence (4); 3.1 Community Service-Learning Project (20); 4.1 Historical information (4); 4.2 Historical Development of Agriculture (4); 4.3 Maps and map work (10); 4.4 Earth and the Solar System (5); 4.5 Weather (5); 4.6 Fieldwork (10); 5.1 Political Development in Africa (5); 5.2 The Constitution of Kenya (5); 5.3 Human Rights (5); 5.4 African Diasporas (5); 5.5 Citizenship (5)
- Check: lessons add up to the design's total of 120.

#### Agriculture ([design](https://drive.google.com/file/d/1ShQA3XZmu_X2jKolAA_rGzbvFVHNe-FA/preview))

- Strands: 1.0 Conservation of Resources; 2.0 Food Production Processes; 3.0 Hygiene Practices; 4.0 Production Techniques
- Sub-strands (suggested lessons): 1.1 Controlling Soil Pollution (7); 1.2 Constructing Water Retention Structures (8); 1.3 Conserving Food Nutrients (9); 1.4 Growing Trees (8); 2.1 Crop Establishment (9); 2.2 Selected Crop Management Practices (8); 2.3 Preparing Animal Products (9); 2.4 Cooking Food (9); 3.1 Hygiene in Rearing Animals (9); 3.2 Laundry: Loose-coloured Items (8); 4.1 Knitting Skills (10); 4.2 Constructing Framed Suspended Garden (10); 4.3 Adding Value to Crop Produce (8); 4.4 Making Homemade Soap (8)
- Check: lessons add up to the design's total of 120.

#### Pre-Technical Studies ([design](https://drive.google.com/file/d/1vBIF-5Z0-hpYxr2YWJIrg1ATzO9f4YRH/preview))

- Strands: 1.0 Foundations of Pre-Technical Studies; 2.0 Communication in Pre-Technical Studies; 3.0 Materials for Production; 4.0 Tools and Production; 5.0 Entrepreneurship
- Sub-strands (suggested lessons): 1.1 Introduction to Pre-Technical Studies (4); 1.2 Safety in the Immediate Environment (6); 1.3 Computer Concepts (6); 2.1 Introduction to Drawing (6); 2.2 Free-hand sketching (10); 2.3 ICT Tools in Communication (8); 3.1 Introduction to Materials (6); 3.2 Metallic Materials (10); 3.3 Non-Metallic Materials (10); 4.1 Measuring and Marking Out Tools (18); 4.2 Computer Hardware (8); 5.1 Introduction to Entrepreneurship (8); 5.2 Production Unit (10); 5.3 Financial Goals (10)
- Check: lessons add up to the design's total of 120.

#### Creative Arts and Sports ([design](https://drive.google.com/file/d/13vhFpDNHHufpz__VRZ5lZUkARfIUra7L/preview))

- Strands: 1.0 Foundations of Creative Arts and Sports; 2.0 Creating and Performing in Creative Arts and Sports; 3.0 Appreciation in Creative Arts and Sports
- Sub-strands (suggested lessons): 1.1 Introduction to Creative Arts and Sports (8); 1.2 Components of Creative Arts and Sports (8); 2.1 Drawing and Painting (10); 2.2 Rhythm (10); 2.3 Javelin and Sculpture (10); 2.4 Melody (10); 2.5 Handball (12); 2.6 Descant Recorder (10); 2.7 Storytelling and Animation (12); 2.8 Football (12); 2.9 Kenyan Folk Songs (10); 2.10 Indigenous Kenyan Craft: Bead work (10); 2.11.1 Swimming, optional (10); 2.11.2 Kenyan Indigenous Games, optional (10); 3.1 Analysis of Creative Arts and Sports (8)
- Check: lessons add up to the design's total of 150, taking one of the two optional sub-strands.

#### Christian Religious Education ([design](https://drive.google.com/file/d/1Vx6Y8lWUiSpWO-MBO58nEOtPlFDM7JA3/preview))

- Strands: 1.0 Overview of Christian Religious Education; 2.0 Creation; 3.0 The Bible; 4.0 The Early Life of Jesus Christ; 5.0 The church in Action; 6.0 Christian Living Today
- Sub-strands (suggested lessons): 1.1 Importance of Studying Christian Religious Education (6); 2.1 Accounts of Creation (6); 2.2 Responsibility over Animals, Fish and Birds (6); 2.3 Responsibility over Plants (6); 2.4 Use and Misuse of God's Creation (6); 3.1 Functions of the Bible (6); 3.2 Divisions of the Bible (6); 3.3 Bible Translations (6); 3.4 Leadership in the Bible: Moses (7); 4.1 Background to the Birth of Jesus Christ (6); 4.2 Annunciation of the Birth of John the Baptist (7); 4.3 The Birth and Childhood of Jesus Christ (7); 5.1 Selected Forms of Worship (6); 5.2 Role of the Church in Education and Health (5); 6.1 Human Sexuality (7); 6.2 Christian Marriage and Family (7); 6.3 Alcohol, Drugs and Substance use (7); 6.4 Gambling (6); 6.5 Social Media (7)
- Check: lessons add up to the design's total of 120.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/1kdOYtnA1cJVgipZI2i8soM00d0jVW4io/preview))

- Strands: 1.0 Manifestations of Paramatma; 2.0 Scriptures; 3.0 Principles of Dharma; 4.0 Religious Practices; 5.0 Yog; 6.0 Rites of passage
- Sub-strands (suggested lessons): 1.1 Enlightened Beings (15); 2.1 Scriptural Texts (14); 3.1 Fundamental Principles (14); 4.1 Buddhist Practices (15); 4.2 Places of Worship (16); 5.1 Concepts of Yog (16); 5.2 Path of Devotion (Bhakti Yog) (15); 6.1 Religious Ceremonies (15)
- Check: lessons add up to the design's total of 120.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/1Po_NF_oEsMMYXukVcM82nVEqXS7yY2Zu/preview))

- Strands: 1.0 Qur'an; 2.0 Hadith; 3.0 Pillars of Iman; 4.0 Devotional Acts; 5.0 and 6.0 not read; 7.0 Islamic Heritage and Civilisation
- Sub-strands (suggested lessons): 1.1 Ulumul Qur'an (8); 1.2 Selected Chapters (Surah) (12); 2.1 Ulum al-Hadith (8); 2.2 Selected Hadith (8); 3.1 Significance of Tawheed (4); 3.2 Shirk (8); 4.1 Swalah (10); 4.2 Zakat (5); 4.3 Saum (5); 5.1 Dimensions of Morality in Islam (4); 5.2 Virtues in Islam (5); 5.3 Prohibitions in Islam (8); 6.1 Marriage (6); 6.2 Trade and Finance in Islam (8); 6.3 Contemporary issues (8); 7.1 Reforms introduced by Prophet Muhammad; later 7.x sub-strands not read
- Check: read lessons add up to 107, the design says 120: strand 7 was not fully read.

#### Arabic ([design](https://drive.google.com/file/d/1numDrwyg0qgWR0HOMNxwzZLN1WJcQyLf/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Check: sub-strands are not machine-readable; read the design.

#### French ([design](https://drive.google.com/file/d/1XyzWUEmjBQ7h3rAWF2_plaSdVa5Mslxh/preview))

- Strands: 1.0 Listening and speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (skill named first in each): 1.1 Interactive speaking; 1.2 and 1.7 Oral expression; 1.3 Interactive listening; 1.4 and 1.5 Listening for information; 1.8 Active listening (1.6 and 1.9 not read); 2.1, 2.2 and 2.6 to 2.8 Reading aloud; 2.3 and 2.5 Reading for understanding; 2.9 Guided reading (2.4 not read); 3.1 to 3.4 and 3.6 to 3.8 Guided writing (3.5 and 3.9 not read)
- Check: the design gives no lesson counts in a readable form.

#### German ([design](https://drive.google.com/file/d/1I2zlbTmFwaLjIzkLHHEPegCwi4QxWYtq/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1, 1.3, 1.5, 1.7 and 1.9 Active listening, Oral expression (3 each); 1.2, 1.4, 1.6 and 1.8 Listening for information, Interactive speaking (3 each); 2.4, 2.6 and 2.8 Reading Comprehension (2 each); 2.9 Reading aloud (2); other reading and all writing sub-strands not read
- Check: read lessons add up to 35; the design states no total.

#### Indigenous Language ([design](https://drive.google.com/file/d/1yh_xr49uwn0ohXThoIDuyHh9J2lpUnh2/preview))

- Sub-strands (suggested lessons): 1.1.1 Listening for information (2); 1.2.1 Reading comprehension (2); 1.3.1 Social writing: SMS (2); 2.1.1 Listening for comprehension (2); 2.2.1 Extensive Reading: Library Skills (2); 2.3.1 Essay writing (2); 3.1.1 Attentive listening (2); 3.2.1 Extensive reading: Vocabulary building (2); 3.3.1 Writing for Information (2); 4.1.1 Conversational Skills (2); 4.2.1 Reading for information: Visuals (2); 4.3.1 Creative Writing: Dialogue (2); 5.1.1 Conversational Skills: Tongue Twisters and Riddles (2); 5.2.1 Reading for Information (2); 5.3.1 Creative writing: Narrative composition (2); 6.1.1 Listening for information (2); 6.3.1 Essay writing: expository composition (2); 7.1.1 Intensive listening: Transcription (2); 7.2.1 Reading for information (2); 7.3.1 Writing for information (2); 8.1.1 Storytelling: Fables (2); 8.2.1 Intensive Reading: Trickster stories (2); 8.3.1 Writing to give information (2); 9.1.1 Presentation Skills (2); 9.2.1 Reading for information (2); 9.3.1 Functional writing: Letter of request (2)
- Check: read lessons add up to 52, the design says 60: some sub-strands were missed.

#### Mandarin ([design](https://drive.google.com/file/d/1DEYhWOkEzMRq78C-jAnFj1VzCh9efb-7/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 to 1.3 Oral Expression (3 each); 1.4 and 1.5 Phonological Awareness (3 each); 1.6 Listening for Information (3); 1.7 Oral Expression (3); 1.8 Interactive Speaking (3); 1.9 Listening for Information (3); 2.1 Reading Aloud (2); 2.3 Reading for Understanding (2); 2.4 Reading Aloud (2); 2.5 Guided Reading (2); 2.6 Reading Aloud (2); 2.8 Reading for Fluency (2); 2.9 Reading for Understanding (2); 3.1 to 3.9 Guided Writing (1 each)
- Check: read lessons add up to 50, the design says 60: 2.2 and 2.7 were not read.

### Grade 8 (Junior School)

#### English ([design](https://drive.google.com/file/d/1WmQXD4FTiFrInrCQMu1w-cjmPPaLEvw5/preview))

- Sub-strands (suggested lessons): 1.1.1 Polite Language: telephone etiquette (2); 1.2.1 Independent reading; 1.3.1 Word classes: Compound Nouns (2); 1.4.1 Intensive reading: class reader, sequencing; 1.5.1 Writing legibly and neatly (2); 2.1.1 Oral presentations: songs (2); 2.2.1 Intensive Reading: Simple poems (2); 2.3.1 Word classes: Collective Nouns (2); 2.4.1 Class reader: setting (time and place); 2.5.1 Mechanics of Writing: Punctuation (2); 3.1.1 Listening Comprehension (2); 3.2.1 Intensive reading: given texts (2); 3.3.1 Word Classes: Primary Auxiliaries (2); 3.4.1 Intensive reading: poetry (2); 3.5.1 Paragraphing: Sequencing of Ideas (2); 4.1.1 Listening Comprehension: Selective Listening (2); 4.2.1 Intensive reading: reading strategies (2); 4.3.1 Verbs and tenses (2); 4.4.1 Class reader: characters; 4.5.1 Paragraphing: Connectors of sequence (2); 5.1.1 Pronunciation (2); 5.2.1 Study Skills: Reference Materials (2); 5.3.1 Word Classes: adjectives (2); 5.4.1 Class reader: style (dialogue and repetition); 5.5.1 Functional Writing: Apology Letters (2); 6.1.1 Conversational skills: disagreeing politely (2); 6.2.1 Reading fluency: poem (2); 6.3.1 Word Classes: Adverbs (2); 6.4.1 Class reader: main idea; 6.5.1 Commonly misspelt words (2); 7.1.1 Listening for details: responding appropriately; 7.2.1 Intensive reading: visuals (2); 7.3.1 Word Classes: Pronouns (2); 7.4.1 Class Reader: relationship between characters; 7.5.1 The writing process: narrative composition (2); 8.1.1 Listening and Responding: Oral Narratives, Myths (2); 8.2.1 Intensive reading: poem (2); 8.3.1 Word Classes: Simple prepositions (2); 8.4.1 Intensive reading: poetry (2); 8.5.1 Composition: self assessment (2); 9.1.1 Pronunciation: sounds and stress; 9.2.1 Extensive Reading: Grade appropriate fiction, Characters (2); 9.3.1 Word Classes: Conjunctions (because, that, when, if, unless, since) (2); 9.4.1 Intensive Reading: Similes and metaphors (2); 9.5.1 Narrative Composition; 10.1.1 Oral Presentations (2); 10.2.1 Study skills: note making (2); 10.3.1 Word Classes: Demonstratives and Quantifiers (2); 10.4.1 Class reader: relating events to real life; 10.5.1 Functional Writing: Thank you and Congratulatory notes (2); 11.1.1 Conversational Skills: interviews (2); 11.2.1 Extensive Reading: non-fiction materials (2); 11.3.1 Word Classes: Adverbs (2); 11.4.1 Class reader: lessons learnt; 11.5.1 Mechanics of Writing: Prefixes and Suffixes (2); 12.1.1 Listening to respond: attitude (2); 12.2.1 Intensive Reading: Comprehension Strategies (2); 12.3.1 Phrasal Verbs (2); 12.4.1 Class reader: writing about characters; 12.5.1 Writing process: dialogues (2); 13.1.1 Extensive Listening: poems (2); 13.2.1 Intensive Reading: comprehension strategies (2); 13.3.1 Word Classes: Compound Sentences (2); 13.4.1 Class reader: style (personification); 13.5.1 Creative Narrative Composition: Idioms (2); 14.1.1 Pronunciation and Intonation: silent letters, as read (2); 14.2.1 Study skills: summary and note making (2); 14.3.1 Sentences: Active and Passive Voice (2); 14.4.1 Class reader: relating ideas to real life; 14.5.1 Creative Writing: Descriptive Writing (2); 15.1.1 Oral reports: events (2); 15.2.1 Reading Fluency (2); 15.3.1 Types of Sentences: Interrogative sentences (2); 15.4.1 Poems (2); 15.5.1 Functional Writing: Personal Journals (2)
- Check: read lessons add up to 120, the design says 150: the class reader sub-strands' counts were not read (2 each would make 150).

#### Kiswahili ([design](https://drive.google.com/file/d/1l-TPHn7cSCasqwb7auMUX2Cbtcu2cWoI/preview))

- Themes: 1.0 USAFI WA SEHEMU ZA UMMA; 2.0 MATUMIZI YAFAAYO YA DAWA; 3.0 DHIKI ZINAZOKUMBA WANYAMA; 4.0 MATUMIZI BORA YA MALIASILI; 5.0 MAJUKUMU YA KIJINSIA; 6.0 USALAMA NYUMBANI; 7.0 KUHUDUMIA WENYE MAHITAJI MAALUM; 8.0 UHALIFU WA MTANDAONI; 9.0 MAJUKUMU YA MNUNUZI; 10.0 KUKABILIANA NA HISIA; 11.0 HAKI ZA WATOTO; 12.0 MAGONJWA YASIYOAMBUKIZWA; 13.0 HESHIMA KWA TAMADUNI ZA WENGINE; 14.0 KUWEKA AKIBA; 15.0 MAADILI YA KIJAMII
- Sub-strands (suggested lessons): 1.1.1 Kusikiliza na Kujibu Mahojiano (2); 1.2.1 Kusoma kwa Ufahamu: Kifungu cha Simulizi (2); 2.1.1 Kusikiliza kwa Kina: Sauti /g/ na /gh/ (2); 2.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (2); 2.3.1 Barua ya kirafiki ya kutoa shukrani (2); 3.1.1 Hadithi: Mighani (2); 3.2.1 Kusoma kwa Kina: Tamthilia (2); 3.3.1 Insha za Kubuni: Insha ya masimulizi (2); 4.1.1 Hadithi: Visasili (2); 4.2.1 Kusoma kwa Ufasaha (2); 4.3.1 Insha za Kubuni: Insha ya masimulizi (2); 5.1.1 Kusikiliza Maagizo (2); 5.2.1 Kusoma kwa Ufahamu (2); 5.3.1 Insha ya Maelekezo (2); 6.1.1 Kusikiliza kwa Kufasiri (2); 6.3.1 Insha za Kubuni: Insha ya mdokezo (2); 7.1.1 Usikilizaji Husishi (2); 7.3.1 Insha za Kubuni: Insha ya maelezo (2); 8.1.1 Uzungumzaji wa Papo kwa Hapo (2); 9.2.1 Kusoma kwa Ufahamu: Kifungu cha Kushawishi (2); 9.3.1 Insha za Kubuni: Insha ya masimulizi (2); 10.2.1 Kusoma kwa Kina: Tamthilia, Wahusika (2); 10.3.1 Barua Rasmi ya Kuomba Msaada (2); 10.4.1 Vinyume vya Vitenzi na Vielezi (2); 11.1.1 Kuzungumza kwa Kutumia Vidokezo vya Hoja (2); 11.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (2); 11.3.1 Insha za Kubuni: Insha ya maelezo (2); 12.1.1 Kusikiliza kwa Makini (2); 12.2.1 Kusoma kwa Ufasaha (2); 12.3.1 Insha za Kiuamilifu: Hotuba ya kutoa ufafanuzi (2); 12.4.1 Aina za Sentensi: Sentensi changamano (2); 13.1.1 Hadithi: Wahusika (2); 13.2.1 Kusoma kwa Kina: Tamthilia, Mbinu za lugha (2); 13.3.1 Insha za Kubuni: Insha ya maelezo (2); 14.1.1 Hadithi: Matumizi ya lugha (2); 14.2.1 Kusoma kwa Ufahamu: Kifungu cha mjadala (2); 14.3.1 Insha za Maelekezo (2); 14.4.1 Udogo wa Nomino (2); 15.1.1 Usikilizaji Husishi (2); 15.2.1 Ufupisho (2); 15.3.1 Baruapepe ya Kiofisi (2); 15.4.1 Usemi Halisi na Usemi wa Taarifa (2)
- Check: read lessons add up to 84, the design says 120: about a third of the sub-strands were missed.

#### Mathematics ([design](https://drive.google.com/file/d/1ttNvzuQbHUnABVcP-TAoix8-TVmehYph/preview))

- Strands: 1.0 Numbers; 2.0 Algebra; 3.0 Measurements; 4.0 Geometry; 5.0 Data Handling and Probability
- Sub-strands (suggested lessons): 1.1 Integers (6); 1.2 Fractions (6); 1.3 Decimals (8); 1.4 Squares and Square roots (6); 1.5 Rates, Ratio, Proportions and Percentages (14); 2.1 Algebraic Expressions (6); 2.2 Linear Equations (7); 3.1 Circles (5); 3.2 Area (10); 3.3 Money (9); 4.1 Geometrical Constructions (12); 4.2 Coordinates and graphs (14); 4.3 Scale Drawing (14); 4.4 Common Solids (16); 5.1 Data Representation and Interpretation (10); 5.2 Probability (7)
- Check: lessons add up to the design's total of 150.

#### Integrated Science ([design](https://drive.google.com/file/d/1RpqZRmeMywbc1Tya0_x-tNJBs75Gy0-v/preview))

- Strands: 1.0 Mixtures, Elements and Compounds; 2.0 Living Things and the Environment; 3.0 Force and Energy
- Sub-strands (suggested lessons): 1.1 Elements and Compounds (18); 1.2 Physical and chemical changes (22); 1.3 Classes of fire (20); 2.1 The Cell (20); 2.2 Movement of Materials in and out of the cell (16); 2.3 Reproduction in human beings (18); 3.1 Transformation of Energy (20); 3.2 Pressure (16)
- Check: lessons add up to the design's total of 150.

#### Social Studies ([design](https://drive.google.com/file/d/1yx30v28nVLKYSByRB9G2Omalh76-ZL6h/preview))

- Strands: 1.0 Social Studies and Personal Management; 2.0 Community Service Learning; 3.0 People and Relationships; 4.0 Natural and Historic Built Environments; 5.0 Political Developments and Governance
- Sub-strands (suggested lessons): 1.1 Self-Improvement (4); 1.2 Self-Esteem Assessment (4); 2.1 Community Service Learning Project (8); 3.1 Scientific Theory about Human Origin (6); 3.3 Trans Saharan Slave Trade (6); 3.4 Population Growth in Africa (6); 3.5 Diversity and interpersonal skills (8); 4.1 Map Reading and Interpretation (12); 4.3 Vegetation in Africa (8); 5.1 The Constitution of Kenya (6); 5.2 Human Rights (8); 5.3 Citizenship (10)
- Check: read lessons add up to 86, the design says 120: 3.2, 4.2 and later sub-strands were not read.

#### Agriculture ([design](https://drive.google.com/file/d/1MzOFhLc8kbRwvjg03q7oeDrbbvux75Wy/preview))

- Strands: 1.0 Conservation of Resources; 2.0 Food Production Processes; 3.0 Hygiene Practices; 4.0 Production Techniques
- Sub-strands (suggested lessons): 1.1 Soil Conservation Measures (10); 1.2 Water Harvesting and Storage (9); 2.1 Kitchen and Backyard Gardening (9); 2.2 Poultry Rearing in a Fold (11); 2.3 Crop Pest and Disease Control (10); 2.4 Preparation of Animal Products (9); 2.5 Preserving Animal Products (9); 2.6 Cooking: Preparing a Balanced Meal (11); 3.1 Cleaning the Kitchen (9); 4.1 Sewing Skills: Constructing Household Items (14); 4.2 Constructing Innovative Animal Waterer (10); 4.3 ICT Support Services (9)
- Check: lessons add up to the design's total of 120.

#### Pre-Technical Studies ([design](https://drive.google.com/file/d/1Cvh2JSBlrHU4z4FKt7uVMgTMXEWq9jdu/preview))

- Strands: 1.0 Foundations of Pre-Technical Studies; 2.0 Communication; 3.0 Materials for production; 4.0 Tools and Production; 5.0 Entrepreneurship
- Sub-strands (suggested lessons): 1.1 Fire Safety (7); 1.2 Data Safety (11); 2.1 Plane Geometry (4); 2.2 Dimensioning (7); 2.3 Plain Scale Drawing (6); 2.4 Visual Programming (14); 3.1 Composite Materials (7); 3.2 Ceramic Materials (7); 4.1 Cutting Tools (15); 4.2 Computer Software (6); 5.1 Bookkeeping (12); 5.2 Income and Budgeting (9); 5.3 Marketing goods and Services (8); 5.4 Distribution of Goods and Services (7)
- Check: lessons add up to the design's total of 120.

#### Creative Arts and Sports ([design](https://drive.google.com/file/d/1ji89ZIdF9ZA5d6rkchqJJYa2G5ZQO5zP/preview))

- Strands: 1.0 Foundations of Creative Arts and Sports; 2.0 Creating and Performing in Creative Arts and Sports; 3.0 Appreciation in Creative Arts and Sports
- Sub-strands (suggested lessons): 1.1 Roles of Creative Arts and Sports (8); 1.2 Components of Creative Arts and Sports (8); 2.1 Drawing and Painting (10); 2.2 Rhythm (10); 2.3 Middle Distance Races and Montage (12); 2.4 Melody (10); 2.5 Netball (12); 2.6 Fabric Decoration (10); 2.7 Descant Recorder (10); 2.8 Verse (10); 2.9 Volleyball (12); 2.10 Kenyan Folk Dance (10); 2.11 Indigenous Kenyan craft: Basketry (10); 2.12.1 Swimming, optional (10); 2.12.2 Kenyan Indigenous Game, optional (10); 3.1 Analysis of Creative Arts and Sports (8)
- Check: lessons add up to the design's total of 150, taking one of the two optional sub-strands.

#### Christian Religious Education ([design](https://drive.google.com/file/d/1ZVqaVImBDLeGVUbLwA54C8zqWZMsr3V8/preview))

- Strands: 1.0 Creation; 2.0 The Bible; 3.0 The Life and Ministry of Jesus: Selected Miracles of Jesus Christ; 4.0 Teachings of Jesus Christ; 5.0 The Church; 6.0 Christian Living Today
- Sub-strands (suggested lessons): 1.1 Origin and Consequences of Sin (6); 1.2 God's Plan for Redemption (6); 2.1 Faith and God's Promises (6); 2.2 Abrahamic Covenant (6); 2.3 Leadership in Israel (Saul) (6); 3.1 Healing of Blind Bartimaeus (7); 3.2 Calming the Storm (7); 3.3 Healing of the Paralytic (7); 4.1 Teaching on Prayer (7); 4.2 The Lost Sheep (7); 5.1 The Holy Spirit (7); 5.2 Acts of Compassion (7); 6.1 Family Relationships (6); 6.2 Human Sexuality: Responsible Sexual Behaviour (7); 6.3 Sacredness of life (7); 6.4 Bullying (7); 6.5 Work: Talents, Gifts and Abilities (7); 6.6 Leisure (7)
- Check: lessons add up to the design's total of 120.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/17tep-A_DwMx7ZHQ_JTtCm6wH6HLISdIW/preview))

- Strands: 1.0 Manifestations of Paramatma; 2.0 Scriptures; 3.0 Principles of Dharma; 4.0 Religious Practices; 5.0 Yoga; 6.0 Sanskaars
- Sub-strands (suggested lessons): 1.1 Enlightened Beings (14); 2.1 Scriptural Texts (13); 3.1 Fundamental Principles (13); 3.2 Buddhist Principles of Dharma: Noble Eightfold Path (13); 4.1 Protocols in Sanatan Dharma (14); 4.2 Protocols in Jain Dharma: Aarti and Mangal Divo (13); 5.1 Path of Action (Karma Yoga) (14); 6.1 Religious Ceremonies (13); 6.2 Buddhist Sanskaars (13)
- Check: lessons add up to the design's total of 120.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/10HXITblf3E9bwYFABlcbv_qA9ZGSSod1/preview))

- Strands: 1.0 Qur'an; 2.0 Hadith; 3.0 Pillars of Iman; 4.0 Devotional Acts; 5.0 and 6.0 not read; 7.0 Islamic Heritage and Civilisation
- Sub-strands (suggested lessons): 1.1 Modes of preservation of the Qur'an (4); 1.2 Divisions of the Qur'an (6); 1.3 Selected verses (Al-Luqman 12-19) (8); 2.1 Ulum al-Hadith (7); 2.2 Selected Hadith (6); 3.1 Belief in revealed scriptures (7); 3.2 Ulul-Azm Prophets (5); 4.1 Prayers on special occasions (5); 4.2 Hajj and Umrah (7); 5.1 Commanding good and forbidding evil (6); 5.2 Virtues in Islam (6); 5.3 Prohibitions in Islam (16); 6.1 Divorce (4); 6.2 Types of divorce (5); 6.3 Trade and Finance in Islam (6); 6.4 Human Rights (6); 7.1 The Rightly Guided Caliphs (16)
- Check: lessons add up to the design's total of 120.

#### Arabic ([design](https://drive.google.com/file/d/1NfGYxAz5-4jS_uwouuhwT40ieEgQRs98/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Check: sub-strands are not machine-readable; read the design.

#### French ([design](https://drive.google.com/file/d/1wLw_tfQGzPV-uu8Ept6eg8onLSoJAYyP/preview))

- Strands: 1.0 Listening and speaking; 2.0 Reading; 3.0 Writing
- Sub-strands: only 1.1, 1.6 and 1.9 Interactive speaking, 1.3 Listening for understanding and 2.1 Reading for fluency were read
- Check: mostly not machine-readable; read the design.

#### German ([design](https://drive.google.com/file/d/1irJwC6GArXWf934-_xCDiaGQYJQZHv5m/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1, 1.3, 1.7 and 1.9 Oral Expression, Active listening (3 each); 1.2, 1.4, 1.6 and 1.8 Interactive Speaking, Listening for Information (3 each); 1.5 Active Listening (3); 2.2, 2.4, 2.6 and 2.8 Reading Comprehension (2 each); other reading and all writing sub-strands not read
- Check: read lessons add up to 35; the design states no total.

#### Indigenous Language ([design](https://drive.google.com/file/d/1WEG5wJplprPae9blpB9oVyI1UaVrq-xj/preview))

- Sub-strands (suggested lessons): 1.1.1 Listening for information (2); 1.2.1 Reading for comprehension (2); 1.3.1 Essay writing: Expository essay (2); 2.1.1 Listening for comprehension (2); 2.2.1 Extensive reading: Library skills (2); 2.3.1 Social writing: Cards (2); 3.1.1 Attentive listening (2); 3.2.1 Extensive Reading (2); 3.3.1 Writing for information: Paragraphs (2); 4.1.1 Public speaking: Impromptu speech (2); 4.2.1 Reading for information: Poetry (2); 4.3.1 Writing to give information (2); 5.1.1 Storytelling (2); 5.2.1 Reading for information (2); 5.3.1 Creative writing: Poetry (2); 6.1.1 Self-expression: interviews (2); 6.2.1 Reading for comprehension: Play (2); 6.3.1 Writing to give information: Dialogue (2); 7.1.1 Presentation skills: Debate (2); 7.2.1 Reading for information (2); 7.3.1 Essay writing: Descriptive composition (2); 8.1.1 Story telling: Ogre narrative (2); 8.2.1 Intensive reading: Ogre stories (2); 8.3.1 Creative writing: Songs (2); 9.1.1 Presentation skills: Songs (2); 9.2.1 Reading for information (2); 9.3.1 Functional Writing: Posters (2)
- Check: read lessons add up to 54, the design says 60: some sub-strands were missed.

#### Mandarin ([design](https://drive.google.com/file/d/1KxyvR6lreOFJQ8LcdFuWCQteJvSUGJrI/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 and 1.2 Active Listening (3 each); 1.3 and 1.9 Interactive Speaking (3 each); 1.4 to 1.6 Oral Expression (3 each); 1.7 and 1.8 Listening for Information (3 each); 2.1, 2.2, 2.4 to 2.7 and 2.9 Reading for Fluency (2 each); 2.3 and 2.8 Reading for Understanding (2 each); 3.1 to 3.9 Guided Writing (1 each)
- Check: read lessons add up to 54, the design says 60: some sub-strands were missed.

### Grade 9 (Junior School)

#### English ([design](https://drive.google.com/file/d/1ehe01q4q8G-ft1PsA0r7skcz6grZfiNQ/preview))

- Sub-strands (suggested lessons): 1.1.1 Polite Language: Euphemism (2); 1.2.1 Independent Reading: Grade Appropriate Text (2); 1.3.1 Gender Neutral Language (2); 1.4.1 Class reader; 1.5.1 Legibility and Neatness (2); 2.1.1 Oral Literature: Short Forms (2); 2.2.1 Intensive Reading: Simple Poems; 2.3.1 Nouns and Quantifiers (2); 2.4.1 Class reader: Plot; 2.5.1 Mechanics of Writing: Punctuation (2); 3.1.1 Listening comprehension: Grade appropriate texts; 3.2.1 Reading for Information and Meaning (2); 3.3.1 Modal auxiliaries (2); 3.4.1 Poems: Structure (2); 3.5.1 Structure of a paragraph (2); 4.1.1 Selective Listening (2); 4.2.1 Intensive reading: Key events (2); 4.3.1 Present and Past Perfect Aspect (2); 4.4.1 Class reader: characters; 4.5.1 Narrative and Descriptive Paragraphs (2); 5.1.1 Pronunciation (2); 5.2.1 Reference Materials: Dictionary, Thesaurus, Encyclopaedia (2); 5.3.1 Order of Adjectives (2); 5.4.1 Class reader: Style; 5.5.1 Letter of Application (2); 6.1.1 Conversational skills: Negotiation skills; 6.2.1 Reading Fluency (2); 6.3.1 Comparison of Adverbs (2); 6.4.1 Class reader: Themes; 6.5.1 Mechanics of Writing: Spelling (2); 7.1.1 Listening Comprehension: Listening for Detail (2); 7.2.1 Intensive Reading: Interpretation and Evaluation (2); 7.3.1 Relative Pronouns: Interrogative Pronouns; 7.4.1 Class Reader (Intensive reading): characters; 7.5.1 The writing process: Steps (2); 8.1.1 Oral Poetry (2); 8.2.1 Reading for Interpretation (2); 8.3.1 Complex Prepositions (2); 8.4.1 Poetry: Characters (2); 8.5.1 Assessing Writing (2); 9.1.1 Diphthongs and sentence stress (2); 9.2.1 Extensive reading: Grade appropriate fiction; 9.3.1 Conjunctions: Correlative Conjunctions (2); 9.4.1 Class reader: Style; 9.5.1 Narrative compositions (2); 10.1.1 Impromptu Speeches (2); 10.2.1 Study skills: Note making (2); 10.3.1 Determiners: Numerals and Ordinals (2); 10.4.1 Class reader: Play (project) (2); 10.5.1 Filling Forms: Application Forms (2); 11.1.1 Conversation skills: Job Interviews; 11.2.1 Extensive Reading: Fiction (2); 11.3.1 Word Classes: Nouns (2); 11.4.1 Class reader: Lessons learnt; 11.5.1 Mechanics of Writing: Abbreviations and Acronyms (2); 12.1.1 Listening to Respond: Expressing Feelings (2); 12.2.1 Intensive Reading: Comprehension Strategies (2); 12.3.1 Phrasal Verbs (2); 12.4.1 Class reader: Characterisation; 12.5.1 The Writing Process: Dialogue (2); 13.1.1 Extensive Listening: Speeches (2); 13.2.1 Intensive Reading: Visualising and Summarising (2); 13.3.1 Sentences: Complex Sentences (2); 13.4.1 Class reader: Style; 13.5.1 Creative Writing: Idioms (2); 14.1.1 Intonation in sentences: Question tags (2); 14.2.1 Summarising; 14.3.1 Sentences: Direct and Indirect Speech (2); 14.4.1 Class reader: Relating characters and themes to real life; 14.5.1 Descriptive writing; 15.1.1 Oral reports: News (role play); 15.2.1 Reading Fluency (2); 15.3.1 Imperatives and exclamatory sentences; 15.4.1 Intensive reading: Poems (2); 15.5.1 Emails (2)
- Check: read lessons add up to 108, the design says 150: some lesson counts were not read.

#### Kiswahili ([design](https://drive.google.com/file/d/14r0D5u2jy79nZdcixJ2Gu3qTattpY0_Y/preview))

- Themes: 1.0 USAFI WA MAZINGIRA; 2.0 MAZOEZI YA VIUNGO VYA MWILI; 3.0 UTUNZAJI WA WANYAMA; 4.0 UTUNZAJI WA MALIASILI; 5.0 MITAZAMO HASI YA KIJINSIA; 6.0 USALAMA BARABARANI; 7.0 HUDUMA KATIKA ASASI ZA KIJAMII; 8.0 MISUKOSUKO YA KIJAMII; 9.0 MATUMIZI YA VIFAA VYA KIDIJITALI KATIKA BIASHARA; 10.0 KUKABILIANA NA MSONGO WA MAWAZO; 11.0 HAKI ZA KIBINADAMU; 12.0 MAGONJWA YANAYOTOKANA NA MIENENDO YA MAISHA; 13.0 MSHIKAMANO WA KIJAMII; 14.0 MATUMIZI YA KODI; 15.0 MAADILI YA KITAIFA
- Sub-strands (suggested lessons): 1.1.1 Kusikiliza na Kujibu Mjadala (2); 1.2.1 Kusoma kwa Ufahamu: Kifungu cha Simulizi (2); 2.1.1 Kusikiliza kwa Kina: Sauti /b/ na /mb/ (2); 2.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (2); 2.3.1 Insha za Kiuamilifu: Barua ya kirafiki (2); 3.3.1 Insha za Kubuni: Masimulizi (2); 4.2.1 Kusoma kwa Ufasaha (2); 4.3.1 Insha za Kubuni: Masimulizi (2); 5.1.1 Ufahamu wa Kusikiliza (2); 5.2.1 Kusoma kwa Ufahamu (2); 5.3.1 Insha za Kiuamilifu: Shajara (2); 5.4.1 Hali za Masharti -nge- -ngali- (2); 6.1.1 Kusikiliza kwa Kufasiri (2); 6.3.1 Insha za Kubuni: Methali (2); 7.1.1 Kusikiliza kwa Kutathmini (2); 7.3.1 Insha za Kubuni: Maelezo (2); 8.1.1 Uzungumzaji wa Kushawishi (2); 9.1.1 Kusikiliza kwa Kina: Sauti /j/ na /nj/ (2); 9.2.1 Kusoma kwa Ufahamu: Kifungu cha kushawishi (2); 9.3.1 Insha za Kubuni: Masimulizi (2); 10.1.1 Mazungumzo: Malumbano ya utani (2); 10.3.1 Barua Rasmi ya Kuomba Kazi (2); 10.4.1 Vinyume vya Vihusishi (2); 11.1.1 Uzungumzaji Katika Sherehe (2); 11.2.1 Kusoma kwa Mapana: Matini ya kujichagulia (2); 11.3.1 Insha za Kubuni: Maelezo (2); 12.1.1 Ufahamu wa Kusikiliza (2); 12.2.1 Kusoma kwa Ufasaha (2); 12.3.1 Hotuba ya Kushawishi (2); 12.4.1 Aina za Sentensi: Sentensi tata (2); 13.1.1 Mazungumzo: Mawaidha (2); 13.2.1 Kusoma kwa Kina: Ushairi, Mbinu za lugha (2); 13.3.1 Insha za Kubuni: Maelezo (2); 14.1.1 Mazungumzo: Mawaidha (2); 14.2.1 Kusoma kwa Ufahamu: Kifungu cha mjadala (2); 14.3.1 Insha za Kiuamilifu: Shajara (2); 14.4.1 Udogo na Ukubwa wa Nomino (2); 15.1.1 Kusikiliza kwa Kutathmini (2); 15.2.1 Ufupisho (2); 15.3.1 Kujibu Baruapepe (2); 15.4.1 Usemi Halisi na Usemi wa Taarifa (2)
- Check: read lessons add up to 82, the design says 120: some sub-strands were missed.

#### Mathematics ([design](https://drive.google.com/file/d/1HgntYl8nS1zydy8k00KrjEt_zJiMqISL/preview))

- Strands: 1.0 Numbers; 2.0 Algebra; 3.0 Measurements; 4.0 Geometry; 5.0 Data Handling and Probability
- Sub-strands (suggested lessons): 1.1 Integers (6); 1.2 Cubes and Cube Roots (6); 1.3 Indices and Logarithms (8); 1.4 Compound Proportions and Rates of Work (9); 2.1 Matrices (8); 2.2 Equations of Straight Lines (15); 2.3 Linear Inequalities (6); 3.1 Area (8); 3.2 Volume of Solids (8); 3.3 Mass, Volume, Weight, and Density (8); 3.4 Time, Distance, and Speed (10); 3.5 Money (7); 3.6 Approximations and Errors (4); 4.1 Coordinates and Graphs (6); 4.2 Scale Drawing (14); 4.3 Similarity and Enlargement (8); 4.4 Trigonometry (7); 5.1 Data Interpretation (Grouped Data) (6); 5.2 Probability (6)
- Check: lessons add up to the design's total of 150.

#### Integrated Science ([design](https://drive.google.com/file/d/18QAC1qZzTWQv4vso-y1c5qaY9YxeSaUp/preview))

- Strands: 1.0 Mixtures, Elements and Compounds; 2.0 Living Things and the Environment; 3.0 Force and Energy
- Sub-strands (suggested lessons): 1.1 Structure of the atom (14); 1.2 Metals and Alloys (16); 1.3 Water hardness (14); 2.1 Nutrition in Plants (18); 2.2 Nutrition in animals (16); 2.3 Reproduction in plants (20); 2.4 The Interdependence of Life (18); 3.1 Curved mirrors (18); 3.2 Waves (16)
- Check: lessons add up to the design's total of 150.

#### Social Studies ([design](https://drive.google.com/file/d/1gMXIzQnV-F1a7n_dJ82QU2-BTtw3B-NW/preview))

- Strands: 1.0 Social Studies and Career Development; 2.0 Community Service-Learning; 3.0 People and Relationships; 4.0 Natural and Historic Built Environments; 5.0 Political Developments and Governance
- Sub-strands (suggested lessons): 1.1 Pathway Choices (4); 1.2 Pre-career Support Systems (4); 2.1 Community Service Learning Project (8); 3.1 Socio-Economic Practices of Early Humans (6); 3.2 Indigenous knowledge systems in African Societies (8); 3.3 Poverty Reduction (6); 3.4 Population Structure (8); 3.5 Peaceful Conflict Resolution (8); 3.6 Healthy relationships (4); 4.1 Topographical maps (8); 4.2 Internal Land Forming Processes (8); 4.3 Multi-Purpose River Projects in Africa (8); 4.4 Management and Conservation of the Environment (6); 4.5 World Heritage Sites in Africa (6); 5.1 The Constitution of Kenya (8); 5.2 Civic Engagement in Governance (6); 5.3 Kenya's Bill of Rights (8); 5.4 Cultural Globalisation (6)
- Check: lessons add up to the design's total of 120.

#### Agriculture ([design](https://drive.google.com/file/d/14lKcmhXxEMYRHLISkK8j-ZzcCmLE59hf/preview))

- Strands: 1.0 Conservation of Resources; 2.0 Food Production Processes; 3.0 Hygiene Practices; 4.0 Production Techniques
- Sub-strands (suggested lessons): 1.1 Conserving Animal Feed: Hay (12); 1.2 Conserving Leftover Food (11); 1.3 Integrated Farming (12); 2.1 Organic Gardening (14); 2.2 Storage of Crop Produce (10); 2.3 Cooking: Using Flour Mixtures (14); 3.1 Cleaning Waste Disposal Facilities (9); 3.2 Disinfecting Clothing and Household Articles (12); 4.1 Grafting in Plants (13); 4.2 Homemade Sun Dryer (13)
- Check: lessons add up to the design's total of 120.

#### Pre-Technical Studies ([design](https://drive.google.com/file/d/1sHIe4eN9oE8ojrjBPojqHj7YIdYdFWzP/preview))

- Strands: 1.0 Foundations of Pre-Technical Studies; 2.0 Communication in Pre-Technical Studies; 3.0 Materials for Production; 4.0 Tools and Production; 5.0 Entrepreneurship
- Sub-strands (suggested lessons): 1.1 Safety on Raised Platforms (8); 1.2 Handling Hazardous Substances (9); 1.3 Self-Exploration and Career Development (6); 2.1 Oblique Projection (14); 2.2 Visual Programming (15); 3.1 Wood (8); 3.2 Handling Waste Materials (8); 4.1 Holding Tools (8); 4.2 Driving Tools (8); 4.3 Project (20); 5.1 Financial Services (4); 5.2 Government and Business (6); 5.3 Business Plan (6)
- Check: lessons add up to the design's total of 120.

#### Creative Arts and Sports ([design](https://drive.google.com/file/d/1XONxUP98Z6I85bPKx7CYIsAkEucl_dm-/preview))

- Strands: 1.0 Foundations of Creative Arts and Sports; 2.0 Creating and Performing in Creative Arts and Sports; 3.0 Appreciation in Creative Arts and Sports
- Sub-strands (suggested lessons): 1.1 Careers in Creative Arts and Sports (10); 1.2 Components of Creative Arts and Sports (10); 2.1 Drawing and Painting (12); 2.2 Rhythm (12); 2.3 Athletics and Mosaic (14); 2.4 Melody (12); 2.5 Rugby (12); 2.6 Photography (10); 2.7 Descant Recorder (10); 2.8 Play (12); 2.9 Basketball and Logo Design (14); 2.10 Indigenous Kenyan Crafts (10); 2.11.1 Swimming, optional (10); 2.12.2 Kenyan Indigenous Games, optional (10); 3.1 Analysis of Creative Arts and Sports (12)
- Check: read lessons add up to 170 with both optional sub-strands, the design says 150: the optional ones are alternatives.

#### Christian Religious Education

Not listed on KICD's Junior School page for Grade 9. Unverified.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/1ePaw7pIrLG3AjX2mbTXIEimXTRnkdfuC/preview))

- Strands: 1.0 Manifestations of Paramatma; 2.0 Scriptures; 3.0 Principles of Dharma; 4.0 Religious Practices; 5.0 Yog; 6.0 not read
- Sub-strands (suggested lessons): 1.1 Enlightened Beings (20); 2.1 Scriptural Texts and Role of Sikh Scriptures (20); 3.1 Sikh Principles of Dharma (20); 4.2 Rituals and Protocols (20); 5.1 Knowledge (Gyan/Jnan Yog) (20); 6.2 Sikh Sanskaars (20)
- Check: lessons add up to the design's total of 120.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/1QAtDW4Pq0enTVPOb32TlfQzge2au4RRC/preview))

- Strands: 1.0 Qur'an; 2.0 Hadith; 3.0 Pillars of Iman; 4.0 Devotional Acts; 5.0 and 6.0 not read; 7.0 Islamic Heritage and Civilisation
- Sub-strands (suggested lessons): 1.1 Ulum al-Qur'an (7); 1.2 Selected Chapter: Surah Al-Hujurat (Q 49) (5); 2.1 Ulum al-Hadith (10); 2.2 Selected Hadith (8); 3.1 Belief in the Last Day (Day of Judgement) (5); 3.2 Belief in Qadar (4); 4.1 Shariah (Islamic law) (6); 4.2 Tawbah (Repentance) (5); 5.1 Virtues in Islam (9); 5.2 Significance of Islamic Morality (2); 5.3 Prohibitions in Islam (6); 6.1 Domestic violence (6); 6.2 Iddah (5); 6.3 Child custody (4); 6.4 Polygamy in Islam (6); 6.5 Trade and Finance in Islam (6); 6.6 Contemporary Issues (6); 7.1 Islam in Kenya (7); 7.2 Unity of Muslims (4); 7.3 Muslim Institutions (9)
- Check: lessons add up to the design's total of 120.

#### Arabic ([design](https://drive.google.com/file/d/14N6beLZiLrDRAxvHQE-w7e7rf-2xaCkq/preview))

- Not read: the design would not open in the viewer; read the design.

#### French ([design](https://drive.google.com/file/d/1KM4ezz3BKbm3l3kdb9O6XWb-jDscdl4n/preview))

- Strands: 1.0 Listening and speaking; 2.0 Reading; 3.0 Writing
- Sub-strands: 1.1 Interactive speaking; 1.2 Oral expression; 1.3 Listening for information; 1.4 Listening for information; 2.1 Reading aloud; 2.2 Reading for understanding; 3.1 Guided writing (9); the rest were not read
- Check: the design gives no lesson counts in a readable form.

#### German ([design](https://drive.google.com/file/d/1MDKVJH-QW5Qv7KcDzWU9VCCKD_CDCIrd/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 Active Listening, Interactive speaking (3); 1.2 Listening for information, Oral Expression (3); 1.3 Active Listening, Interactive speaking (3); 1.4 Listening for information, Oral Expression (3); 1.5 Active Listening, Interactive speaking (3); 1.6 Listening for information, Oral Expression (3); 1.7 Active Listening, Interactive speaking (3); 1.8 Listening for information, Oral Expression (3); 1.9 Active Listening, Interactive speaking (3); 2.1 Extensive Reading (2); 2.2 Speed Reading (2); 2.3 Skimming for information (2); 2.4 Reading for fluency, Scanning for information (2); 2.6 Skimming for information (2); 2.7 Reading for Communication (2); 2.8 Reading Comprehension (2); 2.9 Scanning for information (2)
- Check: read lessons add up to 43, the design says 54: some sub-strands were missed.

#### Indigenous Language ([design](https://drive.google.com/file/d/1CS2EzUFDl3wJ_zJKWI302GsAkRF3KfP6/preview))

- Sub-strands (suggested lessons): 1.1.1 Listening for Information (2); 1.2.1 Reading for Comprehension (2); 1.3.1 Handwriting (2); 2.1.1 Listening for Comprehension (2); 2.2.1 Reading for Comprehension: Poetry (2); 2.3.1 Social Writing: Email (2); 3.1.1 Pronunciation (2); 3.2.1 Extensive Reading: Library skills (2); 3.3.1 Creative Writing: Poetry (2); 4.1.1 Conversation skills: Negotiation (2); 4.2.1 Extensive reading: short stories (2); 4.3.1 Essay writing (2); 5.1.1 Presentation Skills: Public speaking (2); 5.2.1 Reading for Information: Plays (2); 5.3.1 Creative Writing: Plays (2); 6.1.1 Intensive Listening (2); 6.2.1 Reading for Comprehension (2); 6.3.1 Writing for information: Homonyms (2); 7.1.1 Presentation Skills: Debate (2); 7.2.1 Reading for Information (2); 7.3.1 Assessment of Writing: Narrative Composition (2); 8.1.1 Storytelling: Legends (2); 8.2.1 Intensive Reading: Legends (2); 8.3.1 Creative writing: short story (2); 9.1.1 Presentation Skills (2); 9.2.1 Extensive reading: Grade-appropriate texts (2); 9.3.1 Functional Writing: Letters of Application (2)
- Check: read lessons add up to 54, the design says 60: some sub-strands were missed.

#### Mandarin ([design](https://drive.google.com/file/d/1Qn8CsuytmDlsnmfaf89KAZ3Fg2y-bYe2/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing
- Sub-strands (suggested lessons): 1.1 Oral Expression (3); 1.2 Interactive Speaking (3); 1.3 Phonological Awareness (3); 1.4 Oral Expression (3); 1.5 Interactive Speaking (3); 1.6 Oral Expression (3); 1.7 Oral Expression (3); 1.8 Oral Expression (3); 1.9 Active Listening (3); 2.1 Reading for Information (2); 2.2 Reading for Fluency (2); 2.3 Reading for Understanding (2); 2.4 Reading for Comprehension (2); 2.5 Reading for Understanding (2); 2.6 Reading for Fluency (2); 2.7 Reading for Understanding (2); 2.8 Reading Fluency (2); 2.9 Reading for Fluency (2); 3.1 to 3.9 Guided Writing (1 each)
- Check: read lessons add up to 54, the design says 60: some sub-strands were missed.

### Grade 10 (Senior School)

#### Agriculture ([design](https://drive.google.com/file/d/1AWkdwe-QpHx3wcyjjBM_ALRAnrC_X6ER/preview))

- Strands: 1.0 Crop Production; 2.0 Animal Production; 3.0 Agricultural Technologies and Entrepreneurship
- Sub-strands: 1.1 Agricultural Land; 1.2 Properties of soil; 1.3 Land Preparation; 1.4 Field Management Practices, Vegetable pruning, Pruning perennial crop, Top dressing; 1.5 Growing Selected Crops; 1.6 Crop Protection: Weed control; 1.7 General Crop Harvesting; 2.1 Breeds of Livestock, Cattle, Pigs, Rabbits, Sheep, Goats; 2.2 Safe Handling of Animals; 2.3 General Animal Health; 2.4 Beekeeping; 2.5 Animal Rearing Project; 3.1 Tools and Equipment; 3.2 Product Processing and Value Addition; 3.3 Establishing Agricultural Enterprise; 3.4 Marketing agricultural produce; 3.5 Composting Techniques
- Check: the design gives no lesson counts in a readable form.

#### Home Science ([design](https://drive.google.com/file/d/1NUCQjFPtDxCBJ3HerHE7OXM-bLdKili2/preview))

- Strands: 1.0 Food and Nutrition; 2.0 Home Management; 3.0 Clothing and Textiles
- Sub-strands: 1.1 Overview of Home Science; 1.2 Kitchen Layouts and Equipment; 1.3 Food Hygiene and Safety; 1.4 Nutritive Value of Foods; 1.5 Methods of Cooking; 2.1 Hygiene During Puberty; 2.2 Safety in the Home; 2.3 Housing the Family; 2.4 Cleaning the House; 2.5 Laundry Work; 2.6 Consumer Education; 3.1 Sewing Tools, Equipment and Materials; 3.2 Textile Fibres; 3.3 Clothing Construction Processes, Stitches; 3.4 Clothing Construction Processes, Seams; 3.5 Clothing Construction Processes, Management of fullness
- Check: the design gives no lesson counts in a readable form.

#### Computer Studies ([design](https://drive.google.com/file/d/1e5lBROYbbw6JeVCduFMCkWh1MbluV5M8/preview))

- Strands: 1.0 Foundation of Computer Studies; 2.0 Computer Networking; 3.0 Software development
- Sub-strands: 1.1 Evolution of Computers; 1.2 Computer Organisation and Architecture; 1.3 Input/Output (I/O) Devices; 1.4 Computer storage; 1.5 Central Processing Unit (CPU); 1.6 Operating System (OS); 1.7 Computer set up; 2.1 Data communication; 2.2 Data Transmission Media; 2.3 Computer Network Elements; 2.4 Network Topologies; 3.1 Computer Programming Concepts; 3.2 Program Development Overview; 3.3 Identifiers and Operators; 3.4 Control Structures; 3.5 Data Structures; 3.6 Functions
- Check: the design gives no lesson counts in a readable form.

#### Information Communication Technology ([design](https://drive.google.com/file/d/1tT2NXWjmKRIUx4H4mX08-_IJGN5GZ3PT/preview))

- Strands: 1.0 ICT and Society; 2.0 Productivity Tools; 3.0 Internet and Web Technologies
- Sub-strands: 1.1 Introduction to ICT; 1.2 Application Areas of ICT; 1.3 Operating Systems and Utilities; 1.4 Digital Citizenship; 2.1 Word Processing; 2.2 Presentation; 2.3 Desktop Publishing; 3.1 The Internet; 3.2 Digital Communication
- Check: the design gives no lesson counts in a readable form.

#### Fine Arts ([design](https://drive.google.com/file/d/1gGJTA2HJGH8yrJiT5RFEMTc83SOHBQ0i/preview))

- Strands: 1.0 Picture Making Techniques (2D Art); 2.0 Multimedia Arts (2D Art); 3.0 Indigenous Crafts (3D Art)
- Sub-strands: 1.1 Drawing; 1.2 Painting; 1.3 Collage; 2.1 Graphic Design; 2.2 Fabric decoration: Tie and dye; 2.3 Fabric decoration: Batik; 3.1 Pottery; 3.2 Sculpture; 3.3 Macramé; 3.4 Jewellery and Ornamentation; 3.5 Art Appreciation
- Check: the design gives no lesson counts in a readable form.

#### Music and Dance ([design](https://drive.google.com/file/d/1OHOaw5D4XHReOfFu2MyAxMx4PlIRxAb8/preview))

- Strands: 1.0 Foundations of Music and Dance; 2.0 Performing; 3.0 Critical Appreciation
- Sub-strands: 1.1 Rhythm, Semi-quaver, Triplet, Simple time (2/4, 3/4, 4/4 and 3/8); 1.2 Melody in Major Keys; 1.3 Transposition; 1.4 Setting Text to Music; 1.5 Two-Part Harmony; 1.6 Music Notation Software; 1.7 Dance Production; 2.1 Kenyan Folk Songs; 2.2 Western Style Solo Songs; 2.3 Kenyan Indigenous Musical Instruments; 2.4 Western Musical Instruments (Solo Performer); 2.5 Contemporary Dances: Kenyan; 3.1 Kenyan Folk Songs; 3.2 Classical Music (Medieval and Renaissance); 3.3 Music and Dance in Socio-Cultural Context
- Check: the design gives no lesson counts in a readable form.

#### Physical Education ([design](https://drive.google.com/file/d/1F4mCo6uosoo7SxsIvWaf5CmLv3xyhG9y/preview))

- Strands: 1.0 Ball Games; 2.0 Athletics; 3.0 Outdoor Education: Camping
- Sub-strands: 1.1 Football; 1.2 Basketball; 1.3 Netball; 1.4 Badminton; 2.1 Hurdling techniques; 2.2 Middle distance races; 2.3 Cross country; 3.1 Planning for camping; 3.2 Setting up a campsite; 3.3 Camping Activities
- Check: the design gives no lesson counts in a readable form.

#### Sports and Recreation ([design](https://drive.google.com/file/d/1PiDA3G-WHJzMJxfVXDHqvXZLXqTzWNDM/preview))

- Strands: 1.0 Health and Fitness; 2.0 Coaching; 3.0 Officiating
- Sub-strands: 1.1 Sports and Society; 1.2 Body Composition; 1.3 Posture for Efficient Performance; 1.4 Aerobics: floor aerobics, phases of an aerobic session; 1.5 Recreation and Wellness; 1.6 Injuries in Sports; 2.1 Introduction to Coaching; 2.2 Facilities and Equipment in Sports and Recreation; 2.3 Improvisation of equipment and modification of facilities; 2.4 Tactical Skills in Athletics; 2.5 Formations in Game; 2.6 Talent Detection and Identification; 3.1 Principles of Officiating; 3.2 Team and Meet/Game officials
- Check: the design gives no lesson counts in a readable form.

#### Theatre and Film ([design](https://drive.google.com/file/d/1enGiaMZNlf81lSwVmf7F-kOPySRc81pK/preview))

- Strands: 1.0 Creating; 2.0 Production; 3.0 Theatre, Film and Society
- Sub-strands (suggested lessons): 1.1 Introduction to Traditional Kenyan Theatre (6); 1.2 Play Writing (25); 1.3 Poetry writing: Spoken word (15); 2.1 Acting (35); 2.2 Theatre Directing (35); 2.3 Theatre Design (25); 3.1 Theatre Adjudication (20); 3.2 Theatre and Community (25)
- Check: read lessons add up to 186; Senior designs state no yearly total, so this cannot be checked.

#### Arabic ([design](https://drive.google.com/file/d/1Wwsy9kE5Hf6pnolTfMbtEZi4eeTymvd1/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands (partly read): 1.1 Listening Comprehension; 1.3 Speaking Fluency; 1.5 Selective Listening; 1.6 Listening for Gist; 2.1 Reading for Comprehension; 2.2 Reading Fluency; 2.4 Intensive Reading: Poetry; 2.5 Extensive Reading: Library skills; 2.6 Intensive Reading: Arabic Prose; 3.4 Descriptive Writing; 4.5 Word class: Verbs and Tenses
- Check: the design gives no lesson counts in a readable form.

#### French ([design](https://drive.google.com/file/d/1STLTzGqa_atYaumAl6fWAh-kKM5jtybY/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar (the design is also organised by themes; 4.0 Health and 5.0 School Routine were read)
- Sub-strands (partly read): 1.1 Informational listening; 1.2 Listening for Comprehension; 1.5 and 1.6 Interactive Speaking; 2.1, 2.5 and 2.6 Reading for Vocabulary; 2.2 to 2.4 Reading for Comprehension; 3.1 Informative Writing; 3.2 to 3.6 Guided Writing; 4.1 to 4.4 and 4.6 Grammar; 4.5 Language Structures
- Check: the design gives no lesson counts in a readable form.

#### German ([design](https://drive.google.com/file/d/1CP0Ou6183X39e2hrrsKlBXck0ZESpqfW/preview))

- Organised by themes, each with listening and speaking, reading, writing and grammar. Read (partly): 1.1.1 Dialogic Skills; 1.2 Extensive reading; 1.2.2 Reading Comprehension; 1.3 Descriptive writing; 1.4 Grammar: Verbs and Pronouns; 2.1.1 Conversational skills; 2.2.2 Intensive Reading; 2.3.2 Descriptive writing; 3.1.1 Biased listening; 3.2.3 Reading for Specific Information; 3.3.3 Functional Writing: Timetables, Schedules; 4.1.1 Listening for gist; 4.2.2 Reading for Comprehension; 5.2.2 Scanning, Reading and Comprehension; 6.1.6 Listening for details; 6.2.6 Reading comprehension; 6.3.1 Descriptive writing; 6.4.6 Adjectives: Comparative and Superlative
- Check: not machine-readable in full; read the design.

#### Mandarin Chinese ([design](https://drive.google.com/file/d/11hQzVm8eXb4c-RRfhwEENnAbONwoPSL7/preview))

- Organised by themes. Read (partly): 3.2.1 Reading Fluency; 4.1.1 Oral Presentations; 4.2.1 Reading for Information; 4.3.1 Descriptive Writing
- Check: not machine-readable in full; read the design.

#### Business Studies ([design](https://drive.google.com/file/d/1IWWelD1Cfk2TaqhWg8pA1adt1ieKLx7L/preview))

- Strands: 1.0 Business and Money Management; 2.0 Business and Its Environment; 3.0 Government and Global Influence in Business; 4.0 Financial Records in Business
- Sub-strands (suggested lessons): 1.1 Money (10); 1.2 Business Goals (13); 1.3 Budgeting in Business (12); 1.4 Banking (11); 2.1 Business Activities (7); 2.2 Types of Business Ownership (18); 2.3 Social Responsibility of Business (6); 2.4 Entrepreneurship (12); 2.5 Production (12); 2.6 Consumer Satisfaction (10); 3.1 Public Finance (12); 3.2 International Trade (18); 4.1 Business Transactions (9); 4.2 Effects of Business Transactions (12); 4.3 Source Documents and Books of Original Entry (18)
- Check: read lessons add up to 180; Senior designs state no yearly total, so this cannot be checked.

#### Community Service Learning ([design](https://drive.google.com/file/d/15YaAz-FPWv2aa3MmfywqPs3DmFSh0SFD/preview))

- Strands: 1.0 Citizenship; 2.0 Life Skills in Education; 3.0 Action Research; 4.0 Social Entrepreneurship
- Sub-strands: 1.1 Concept of CSL; 1.2 Community Needs; 1.3 Leadership Development; 1.4 Intercultural competence; 2.1 Self-Awareness in the Community; 2.2 Conflict Resolution; 2.3 Responsible Decision Making; 3.1 Introduction to Action Research; 3.2 Problem identification; 3.3 Designing and Implementing an Intervention; 4.1 Introduction to Social Entrepreneurship; 4.2 Opportunity Identification; 4.3 Social Enterprise Planning; 4.4 Resource Mobilisation
- Check: the design gives no lesson counts in a readable form.

#### Geography ([design](https://drive.google.com/file/d/1NOeCbiPRSXjsU0t_1WL0rUAT1sRJBcWb/preview))

- Strands: 1.0 Practical Geography; 2.0 Natural Systems and Processes; 3.0 Human and Economic Activities
- Sub-strands: 1.1 Introduction to Geography; 1.2 Map Reading and Interpretation; 1.3 Statistical Methods; 2.1 Rocks; 2.2 Folding; 2.3 Vulcanicity; 2.4 Earthquakes; 3.1 Agriculture; 3.2 Mining; 3.3 Energy; 3.4 Industry
- Check: the design gives no lesson counts in a readable form.

#### History and Citizenship ([design](https://drive.google.com/file/d/1OfTy7Q2i-MPypS0xoIP6et2R5LPBlmib/preview))

- Strands: 1.0 Themes in Kenyan History and Citizenship; 2.0 not read (its sub-strands are on African history); 3.0 Themes in World History and Citizenship; 4.0 Themes in Contemporary History and Citizenship
- Sub-strands: 1.1 Introduction to History and Citizenship; 1.2 Linguistic groups in Kenya; 1.3 Establishment of colonial rule; 1.4 Public Participation; 1.5 Political and Constitutional developments and challenges since Independence; 1.6 Elections in Kenya; 1.7 National integration; 2.1 Human Developments in Africa; 2.2 African Civilisations up to 19th Century; 2.3 Colonization of Africa; 2.4 Modern Nationalism in Africa; 2.5 read as "Modern Nationalism in Africa" again: check the design; 3.1 Enlightenment ideas and the American revolution; 3.2 International organisations: Commonwealth of nations; 3.3 Modern Slavery and Servitude; 3.4 Global Governance; 4.1 Peace and Conflict transformations in Kenya; 4.2 Digital Citizenship technology; 4.3 Equality and Non-Discrimination
- Check: the design gives no lesson counts in a readable form.

#### English ([design](https://drive.google.com/file/d/1OFcHiuBagmwsfkqWe2aaDCaf_4JR4tt7/preview))

- Organised by themes, each with listening and speaking, reading, grammar in use and writing. Read (partly): 1.5.1 Sentence Fluency; 4.1.1 Selective Listening; 4.3.1 Word Classes: Determiners (articles, demonstratives and possessives); 4.3.2 Phrases: noun and verb phrases; 5.1.1 Interactive Listening; 5.3.2 Phrases: adverb, adjective and prepositional; 5.4.1 Functional Writing: memos, diaries, personal journals; 6.1.1 Responsive Listening; 6.3.2 Clauses: relative and adverbial; 6.4.1 Creative Writing: narrative and descriptive essays; 7.1.1 Critical Listening; 8.1.1 Intensive Listening: visuals; 8.3.1 Clause Patterns: SV, SVO, SVOO; 8.3.2 Sentence types; 9.3.1 Sentences: Active and Passive Voice; 9.3.2 Subject-verb agreement
- Check: not machine-readable in full; read the design.

#### Fasihi ya Kiswahili ([design](https://drive.google.com/file/d/19wYZonmGJeNw9PD4fJLXFb1IlUfp0hUL/preview))

- Read (partly): 1.1.1 Misingi ya Fasihi Simulizi; 1.2.1 Uainishaji wa Mashairi: Utangulizi wa ushairi; 1.3.1 Utangulizi wa Bunilizi na Kazi za Kihalisia; 3.1.1 Uchanganuzi wa Semi; 4.1.1 Uchanganuzi wa Ushairi Simulizi: Nyimbo; 5.1.1 Uchanganuzi wa Mazungumzo; 6.1.1 Uchanganuzi wa Maigizo; 6.2.1 Uchambuzi wa Mashairi: Muundo; 9.1.1 Uchanganuzi wa Ushairi Simulizi: Maghani; 10.1.1 Utafiti: Aina za utafiti; 10.3.1 Utunzi wa Bunilizi na Kazi za Kihalisia
- Check: not machine-readable in full; read the design.

#### Indigenous Languages ([design](https://drive.google.com/file/d/1EMzi8uwtnX5tRXD2EbXCpXI5rkkSE78w/preview))

- Organised by themes. Read (partly): 2.1.1 Conversational Skills; 2.2.1 Study Skills: Pre-reading activities; 2.3.1 Word Classes: Pronouns; 3.3.1 Word Classes: Adjectives; 4.1.1 Oral Presentation Skills: Storytelling; 4.3.1 Verbs and Tense; 4.4.1 Creative Writing: Paragraph development; 5.1.1 Intensive Listening: Oral poems; 5.3.1 Word Classes: Adverbs; 5.4.1 Functional Writing: instructions, public notices, posters; 6.1.1 Oral Presentation Skills: Oral narratives; 6.3.1 Word Classes: Conjunctions; 6.4.1 Creative Writing: narrative and expository compositions; 7.1.1 Attentive listening; 7.3.1 Word Classes: Prepositions; 7.4.1 Functional Writing: letters; 8.3.1 Types of Sentences: Simple Sentences; 8.4.1 Creative Writing: dialogue, poems and songs; 9.3.1 Word formation
- Check: not machine-readable in full; read the design.

#### Kiswahili ([design](https://drive.google.com/file/d/18IUToqMjNfHeduzCW4xULCYnDK6MHs_4/preview))

- Organised by themes. Read (partly): 1.1.1 Ufahamu wa Kusikiliza; 1.2.1 Kusoma kwa Ufasaha: Kifungu simulizi; 1.4.1 Aina za Maneno; 2.2.1 Kusoma kwa Ufahamu: Kifungu simulizi; 2.3.1 Uandishi wa Kiuamilifu: Barua ya kirafiki; 3.1.1 Kuzungumza kwa Kupasha Habari; 3.2.1 Ufupisho; 3.3.1 Uandishi wa Kiuamilifu: Insha ya wasifu; 3.4.1 Nyakati na Hali; 4.1.1 Kusikiliza kwa Kupata Habari; 4.2.1 Kusoma kwa Mapana; 4.3.1 Uandishi wa Kiuamilifu: Ratiba; 5.1.1 Kusikiliza kwa Kupambanua; 5.2.1 Kusoma kwa Kina: Mbinu ya kurashia; 5.3.1 Uhariri wa Matini; 5.4.1 Ukanushaji; 6.1.1 Uzungumzaji wa Papo kwa Hapo; 6.2.1 Kusoma kwa Ufasaha: Kifungu cha maelezo; 6.3.1 Uandishi wa Kiuamilifu: Notisi; 7.1.1 Kuzungumza kwa Ufasaha: Mjadala; 7.2.1 Kusoma kwa Ufahamu; 7.3.1 Uandishi wa Kiuamilifu: Shajara; 8.1.1 Kuzungumza kwa Ufasaha: Ushawishi; 8.2.1 Ufupisho; 8.3.1 Uandishi wa Kiubunifu: Masimulizi kutokana na picha; 9.1.1 Usikilizaji Husishi; 9.2.1 Kusoma kwa Mapana; 9.3.1 Insha za Kiubunifu: Insha fafanuzi; 9.4.1 Aina za Sentensi; 10.1.1 Kusikiliza kwa Kuhakiki; 10.2.1 Kusoma kwa Kina: Mbinu ya kuduhushi; 10.3.1 Tafsiri; 10.4.1 Isimujamii
- Check: not machine-readable in full; read the design.

#### Literature in English ([design](https://drive.google.com/file/d/1zAu0cFvhsNlKDg2f4XMXqx8RSaGfxfww/preview))

- Organised by themes, each with oral literature, poetry, and fiction or non-fiction. Read (partly): 1.3.2 Non-fiction: Introduction; 2.1.1 Oral Narratives: Introduction; 2.2.1 Appreciation of Poetry: Types of poems; 2.3.2 Non-Fiction: Personal Journal; 3.2.1 Appreciation of Poetry: Categories of poems; 3.3.2 Non-Fiction: Personal Journal, language and style; 4.1.1 Short Forms of Oral Literature; 4.2.1 Appreciation of Poetry: Language and Style; 4.3.1 Fiction: The Play from Kenya; 4.3.2 Non-Fiction: Autobiography; 5.2.1 Appreciation of Poetry: Language and style; 5.3.2 Non-Fiction: Autobiography, themes and values; 6.1.1 Songs and Oral Poetry: Lullabies and play songs; 6.2.1 Appreciation of Poetry: Language and Style; 6.3.2 Non-Fiction: Autobiography, language and style; 7.2.1 Appreciation of Poetry: Persona, subject matter, themes; 7.3.2 Non-fiction: Autobiography, writing; 8.1.1 Songs and Oral Poetry: Initiation songs; 8.2.1 Appreciation of Poetry: Imagery; 9.2.1 Appreciation of Poetry: Tone and mood; 9.3.1 Fiction: Anthology of short stories
- Check: not machine-readable in full; read the design.

#### Biology ([design](https://drive.google.com/file/d/146apd-v5RRjkag1oqn214pPStKsSIanK/preview))

- Strands: 1.0 Cell Biology and Biodiversity; 2.0 Anatomy and Physiology of Plants; 3.0 Anatomy and Physiology of Animals
- Sub-strands: 1.1 Introduction to Biology; 1.2 Specimen Collection and Preservation; 1.3 Cell Structure and Specialisation; 1.4 Chemicals of life; 2.1 Nutrition; 2.2 Transport; 2.3 Gaseous Exchange and Respiration; 3.1 Nutrition; 3.2 Transport; 3.3 Gaseous Exchange and Respiration
- Check: the design gives no lesson counts in a readable form.

#### Chemistry ([design](https://drive.google.com/file/d/1R293rOfFoxio7GqwY-mVAolmLDnnHnQ2/preview))

- Strands: 1.0 Inorganic Chemistry; 2.0 Physical Chemistry
- Sub-strands: 1.1 Introduction to Chemistry; 1.2 The Atom; 1.3 The periodic Table; 1.4 Chemical Bonding; 1.5 Periodicity; 2.1 Acids and Bases; 2.2 Introduction to Salts
- Check: the design gives no lesson counts in a readable form.

#### Core Mathematics ([design](https://drive.google.com/file/d/1XwcFQpw5J29rryJUjwJwpd1Py5PWDpqu/preview))

- Strands: 1.0 Numbers and Algebra; 2.0 Measurements and Geometry; 3.0 Statistics and Probability
- Sub-strands (partly read): 2.6 Area of a Part of a Circle; 3.1 Statistics I; 3.2 Probability I; the rest were not read
- Check: not machine-readable in full; read the design.

#### Essential Mathematics ([design](https://drive.google.com/file/d/1_pRZqZQQ_XiSbJc5BFUNgKPjlo5XSu7X/preview))

- Strands: 1.0 Numbers and Algebra; 2.0 Measurement and Geometry; 3.0 Statistics and Probability
- Sub-strands: 1.1 Real Numbers; 1.2 Indices; 1.3 Quadratic Equations; 2.1 Similarity and Enlargement; 2.2 Reflection; 2.3 Trigonometry; 2.4 Area of Polygons; 2.5 Area of a Part of a Circle (sector, segment); 2.6 Surface area of solids; 2.7 Volume and Capacity; 2.8 Commercial Arithmetic; 3.1 Statistics I (ungrouped data); 3.2 Probability I
- Check: the design gives no lesson counts in a readable form.

#### General Science ([design](https://drive.google.com/file/d/18-lTCJ258Gno5vyBKnwXV7gd00CxPZtW/preview))

- Strands: 1.0 Life Science; 2.0 Matter and Chemical Reactions; 3.0 Natural Physical Science
- Sub-strands: 1.1 Introduction to General Science; 1.2 The Cell; 1.3 Nutrition in Animals; 1.4 Transport in Plants; 1.5 Respiration; 1.6 Plant Growth and Development; 1.7 Microorganisms; 2.1 The Periodic Table; 2.2 Chemical Families; 2.3 Chemical Bonding; 2.4 Acids, Bases and Salts; 2.5 Rates of Reactions; 3.1 Turning Effect of Force; 3.2 Linear Motion; 3.3 Waves; 3.4 Magnetism and Electromagnetic Induction
- Check: the design gives no lesson counts in a readable form.

#### Physics ([design](https://drive.google.com/file/d/1vBYR4lx-zLtdjAe3n9FCJv7D0wiLhAGc/preview))

- Strands: 1.0 Mechanics and Thermal Physics; 2.0 Waves and Optics; 3.0 Electricity and Magnetism; 4.0 Environmental and Space Physics
- Sub-strands: 1.1 Introduction to Physics; 1.2 Pressure; 1.3 Mechanical Properties of Materials; 1.4 Temperature and Thermal Expansion; 1.5 Moments and Equilibrium; 1.6 Energy, Work, Power and Machines; 2.1 Properties of Waves; 2.2 Radioactivity and Stability of Isotopes; 3.1 Electrostatics; 3.2 Current Electricity; 3.3 Introduction to Electronics; 4.1 Greenhouse Effect and Climate Change; 4.2 Introduction to Space Physics
- Check: the design gives no lesson counts in a readable form.

#### Christian Religious Education ([design](https://drive.google.com/file/d/1i35Q_3RZ475rMpPaD49PmgV-uhPCWH5-/preview))

- Strands: 1.0 The Old Testament; 2.0 The New Testament; 3.0 Church in Action; 4.0 Christian Living Today
- Sub-strands: 1.1 The Holy Bible; 1.2 Methods of Studying the Holy Bible; 1.3 Redemption after the Fall of Man; 1.4 Stewardship Over Creation; 1.5 The Exodus; 1.6 The Sinai Covenant; 1.7 Loyalty to God (Elijah); 1.8 The Old Testament Prophecies; 1.9.1 Background of Prophet Amos; 1.9.2 Teachings of Prophet Amos; 2.1 The New Testament Books; 2.2 The Infancy and Early Life of Jesus Christ; 2.3 Galilean Ministry; 2.4 Paul's First Letter to the Corinthians; 3.1 The Holy Spirit; 3.2 The Gifts of the Holy Spirit; 3.3 The Holy Trinity; 3.4 Sacraments: Baptism, The Lord's Table or Eucharist; 4.1 Christian Ethics and Morality; 4.2 Human Rights (Gender Based Violence); 4.3 Human Sexuality; 4.4 Marriage and Family; 4.5 Christian Response to Modern Medicine, Science and Technology
- Check: the design gives no lesson counts in a readable form.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/1I2XV5G-tc8SmYaX9Lx6l5t4ikJ91wvjN/preview))

- Strands: 1.0 Manifestations of Paramatma; 2.0 Scriptures; 3.0 Principles of Dharma; 4.0 Cultural Practices
- Sub-strands: 1.1 Trimurti and DashAvatars; 1.2 Jain Tirthankar; 1.3 Buddhist Views; 1.4 Guru's Grace: Sikh faith; 2.1 Origin and Development; 2.2 Ethical and Moral Teachings; 2.3 Prominent Personalities; 3.1 Core Beliefs; 3.2 Introduction to the Law of Karma; 4.1 Music: Vocal Music; 4.2 Instrumental music; 4.3 Dances (Folk and Classical)
- Check: the design gives no lesson counts in a readable form.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/1yOkFItNFdP7iZ1lcblWIAU6WkmRQb5m-/preview))

- Strands: 1.0 Study of the Quran and Hadith; 2.0 not read (its sub-strands are on devotional acts and Muamalat); 3.0 Akhlaq; 4.0 Islamic History and Civilisation
- Sub-strands: 1.1 Compilation and standardisation of the Qur'an; 1.2 Diacriticalisation of the Qur'an; 1.3 Types of verses; 1.4 Asbabu al-nuzuul (reasons for revelation); 1.5 Selected verses: Surah al-Furqan (Q. 25:61-77); 1.6 Ulum al-Hadith: Isnad, Matn; 1.7 Selected Hadith; 2.1 Prayers on special occasions; 2.2 Funeral Rites: ghusul, kafan, swalah, dafan; 2.3 Administration of Zakat; 2.4 Types of Divorce; 2.5 Care for widows; 2.6 Governance in Islam: shura, accountability, justice; 2.7 Labour Relations in Islam; 2.8 Ethics of Da'wa (propagation); 3.1 Foods and drinks; 3.2 Virtues: Islamic clothing and adornment; 3.3 Virtues: manners of walking; 3.4 Virtues: honesty; 3.5 Prohibitions in Islam; 4.1 Muslim Dynasties: Rise of the Umayyad Dynasty; 4.2 Islam in Tanzania and Uganda; 4.3 Muslim scholars
- Check: the design gives no lesson counts in a readable form.

#### Aviation ([design](https://drive.google.com/file/d/1KnaB7YU8F0Tgd483lA0PY31dluH6GzSp/preview))

- Strands: 1.0 Foundations of Aviation; 2.0 Aircraft Basic Construction; 3.0 Flight Operations; 4.0 Airport Operations
- Sub-strands: 1.1 Introduction to Aviation; 1.2 Safety in the Aviation Workplace; 1.3 Airport Safety; 2.1 Aircraft Components; 2.2 Aircraft Tools and Materials; 2.3 Aircraft Related Drawing: Isometric Drawing; 3.1 Aviation Weather; 3.2 Aviation Communication; 3.3 Aerodynamics of Flight; 4.1 The Airport; 4.2 Airport Business Services
- Check: the design gives no lesson counts in a readable form.

#### Building Construction ([design](https://drive.google.com/file/d/1Me5EvPkj2KugmZfDQ7sDmSXwiVe5oPlr/preview))

- Strands: 1.0 Foundation of Building Construction; 2.0 Related Drawing; 3.0 Building Construction Processes; 4.0 Building Services
- Sub-strands: 1.1 Introduction to Building Construction; 1.2 Site Preparation; 2.1 Isometric Drawing; 2.2 Computer Aided Drawing; 3.1 Concreting; 3.2 Foundations; 3.3 Timbering; 3.4 Foundation Walling; 3.5 Ground Floors; 4.1 Plumbing Tools and Equipment; 4.2 Plumbing Materials; 4.3 Pipework
- Check: the design gives no lesson counts in a readable form.

#### Electricity ([design](https://drive.google.com/file/d/1DohFLCqnrjdaifgNolv40vdpLNLPo67C/preview))

- Strands: 1.0 Fundamentals of Electricity; 2.0 Electrical Machines; 3.0 Electrical Installation; 4.0 Electronics
- Sub-strands: 1.1 Introduction to Electricity; 1.2 D.C. Electric Circuits; 1.3 Cells and Batteries; 1.4 Capacitors and Capacitance; 1.5 Pictorial Drawings; 2.1 Magnetism; 2.2 Electro-Magnetism; 2.3 Inductors and Inductance; 3.1 Generation, Transmission and Distribution of Electricity; 3.2 Equipment at the Consumer's Intake Point; 3.3 Final Circuits; 4.1 Semiconductor Theory; 4.2 Semiconductor Diodes; 4.3 Transistors
- Check: the design gives no lesson counts in a readable form.

#### Marine and Fisheries Technology ([design](https://drive.google.com/file/d/14ix9r65U-ZF4dcGc4nuI2LtR5fAKnQyc/preview))

- Strands: 1.0 Fish Biology and Ecology; 2.0 Aquaculture; 3.0 Capture Fisheries
- Sub-strands: 1.1 Fundamentals of Marine and Freshwater Fisheries Technology; 1.2 Fish Morphology and Anatomy; 2.1 Fundamentals of Aquaculture; 2.2 Production Systems; 2.3 Fish Pond; 3.1 Fundamentals of Capture Fisheries; 3.2 Safety and Survival Techniques
- Check: the design gives no lesson counts in a readable form.

#### Media Technology ([design](https://drive.google.com/file/d/15xkH3_MnkVKfikJ2DyyZXf-6tLr6vXXR/preview))

- Strands: 1.0 Fundamentals of Media Technology; 2.0 Media Components; 3.0 Media Entrepreneurship
- Sub-strands: 1.1 Introduction to Media Technology; 1.2 Pre-Production; 1.3 Production; 1.4 Post-production; 2.1 Photography; 2.2 Digital Video Production; 2.3 Audio Production; 3.1 Media Ownership and Management
- Check: the design gives no lesson counts in a readable form.

#### Metalwork ([design](https://drive.google.com/file/d/1WoBDudNEMssactstaIBIq1GzsvZ4AyqL/preview))

- Strands: 1.0 Fundamentals of Metalwork; 2.0 Tools and materials in Metalwork; 3.0 Related drawing in Metalwork; 4.0 Metal joining and finishing processes
- Sub-strands: 1.1 Introduction to Metalwork; 1.2 Safety in the workshop; 2.1 Hand tools and bench tools; 2.2 Measuring and marking out tools; 2.3 Ferrous and Non-ferrous metals; 2.4 Project; 3.1 Scales and conventions; 3.2 Pictorial drawing; 4.1 Methods of joining sheet metal; 4.2 Sheet metal processes; 4.3 Project
- Check: the design gives no lesson counts in a readable form.

#### Power Mechanics ([design](https://drive.google.com/file/d/1AucNtsaKXAyaZC0ow8vs7noaiWND3ku6/preview))

- Strands: 1.0 Fundamentals of Power Mechanics; 2.0 not read; 3.0 Motor Vehicle Systems; 4.0 Engines
- Sub-strands: 1.1 Overview of Power Mechanics as a learning area; 1.2 Evolution of motor vehicles; 1.3 Power Mechanics workshop layout; 1.4 General workshop rules and regulations; 2.4 Blending of lines and curves (2.1 to 2.3 not read); 3.1 Road wheels; 3.2 Motor Vehicle body; 3.3 Motor Vehicle Chassis; 3.4 Motor Vehicle body Joining processes; 4.1 Introduction to Engines; 4.2 Classifications of Engines; 4.3 read as "Classifications of Engine" again: check the design; 4.4 Engine components
- Check: the design gives no lesson counts in a readable form.

#### Woodwork ([design](https://drive.google.com/file/d/1W_7L_7B3WLGvblXw3_6Hp9zs1Vkr33ET/preview))

- Strands: 1.0 Foundations of woodwork; 2.0 Materials; 3.0 Timber processes and products; 4.0 Related drawings
- Sub-strands: 1.1 Overview of Woodwork; 1.2 Wood Workshop; 1.3 Hand Tools and equipment; 2.1 Growth of timber trees; 2.2 Timber conversion and seasoning; 2.3 Adhesives; 3.1 Preparation of Wood; 3.2 Wood working joints; 3.3 Surface preparation; 3.4 Project Activity: Furniture Item; 4.1 Drawing and sketching
- Check: the design gives no lesson counts in a readable form.

### Grade 11 (Senior School)

#### Agriculture ([design](https://drive.google.com/file/d/14pVwCW9ILsBNRKhSpnEwK_NXaC29UhIB/preview))

- Strands: 1.0 Crop Production; 2.0 Animal Production; 3.0 Agricultural Technologies and Entrepreneurship
- Sub-strands: 1.1 Inorganic fertilisers; 1.2 Water conservation, Methods of irrigation, Importance of irrigation; 1.3 Vegetative propagation, Methods of vegetative propagation, Use of vegetative propagation; 1.4 Agroforestry; 1.5 Crop Protection: Pest control; 1.6 Crop production structures; 2.1 Digestive systems of animals; 2.2 Animal health: Parasite control; 2.3 Structures in Animal production; 2.4 Aquaculture; 2.5 Rearing Selected Animals, Management practices; 2.6 Livestock Products, wool shearing, milking; 3.1 Powered tools and equipment; 3.2 Management of agro-byproducts; 3.3 Agribusiness accounts
- Check: the design gives no lesson counts in a readable form.

#### Home Science ([design](https://drive.google.com/file/d/1syYY2i8-6Mu7OTbr9sQyAqk34QOETAKA/preview))

- Strands: 1.0 Food and Nutrition; 2.0 Home Management; 3.0 Clothing and Textiles
- Sub-strands: 1.1 Planning Family Meals; 1.2 Meal Service; 1.3 Food Preservation; 1.4 Cake Making and Decoration; 2.1 Personal Appearance and Etiquette; 2.2 Time and Energy Management; 2.3 Control of Household Pests and Insects; 2.4 Laundering of Fabrics; 2.5 Interior Decoration; 2.6 Budgeting; 3.1 Yarns and Fabrics; 3.2 Pattern Blocks and Pattern Grading; 3.3 Clothing Construction Processes: Pockets; 3.4 Clothing Construction Processes: Openings; 3.5 Clothing Construction Processes: Sewing Notions (fastenings, trimmings); 3.6 Clothing Construction Processes: Waistbands and Hems
- Check: the design gives no lesson counts in a readable form.

#### Computer Studies ([design](https://drive.google.com/file/d/1vBGOwcqmvR8vkJok_T0GQbncQpC2m1M2/preview))

- Strands: 1.0 Foundation of Computer Studies; 2.0 Computer Networking; 3.0 Software Development
- Sub-strands: 1.1 Data Representation; 1.2 Binary Arithmetic Operations; 1.3 Logic Gates; 1.4 Logic Circuits; 2.1 Computer Network Standards and Protocols; 2.2 Network Security; 3.1 Object Oriented Programming (OOP) Concepts; 3.2 Object Oriented Programming Implementation; 3.3 Relational Database Fundamentals; 3.4 Structured Query Language (SQL); 3.5 Web Development Fundamentals
- Check: the design gives no lesson counts in a readable form.

#### Information Communication Technology ([design](https://drive.google.com/file/d/1BB4qErHGCWYfdPQsyPdPUWiaHtvSY4G6/preview))

- Strands: 1.0 ICT and Society; 2.0 Productivity Tools; 3.0 Internet and Web Technologies
- Sub-strands: 1.1 Impacts of ICT on society; 1.2 Digital Citizenship; 2.1 Spreadsheets; 2.2 Database Management Systems (DBMS); 3.1 Web Authoring
- Check: the design gives no lesson counts in a readable form.

#### Fine Arts ([design](https://drive.google.com/file/d/1gsa8ae2Qoc_cwCzUnN-D1i35EmyeYo89/preview))

- Strands: 1.0 Picture Making (2D Art); 2.0 Multimedia Arts (2D Art); 3.0 Indigenous Crafts (3D Art)
- Sub-strands: 1.1 Drawing; 1.2 Painting, Brush stroke technique, Dabbing technique, digital painting techniques; 1.3 Montage; 2.1 Graphic Design (Advertisement); 2.2 Graphic Design (Digital Animation); 2.3 Fabric Decoration (Screen Printing/Serigraphy); 2.4 Fabric Decoration (Block Printing); 3.1 Pottery; 3.2 Sculpture; 3.3 Weaving; 3.4 and 3.5 Art Appreciation
- Check: the design gives no lesson counts in a readable form.

#### Music and Dance ([design](https://drive.google.com/file/d/1nh-7wbrjH19ajvQ3NhUDt0ZwSimHr-GQ/preview))

- Strands: 1.0 Foundations of Music and Dance; 2.0 Performing; 3.0 Critical Appreciation
- Sub-strands: 1.1 Rhythm; 1.2 Melody in Minor Keys; 1.3 Translation; 1.4 Setting Text to Music; 1.5 Three-Part Harmony; 1.6 Music Production; 1.7 Dance Production; 2.1 Kenyan Folk dances; 2.2 Choral Music; 2.3 Kenyan Indigenous Instrumental Ensembles; 2.4 Western Musical Instruments (Solo Performer); 2.5 Contemporary Dances from Africa; 3.1 Kenyan Folk Dances; 3.2 Classical Music (Baroque and Classical); 3.3 Music and Dance and Mass Media
- Check: the design gives no lesson counts in a readable form.

#### Physical Education ([design](https://drive.google.com/file/d/1Z7Ck5FpyNI9Dpd136HO6DAUGRvxtiSE7/preview))

- Strands: 1.0 Games; 2.0 Athletics; 3.0 Outdoor Education: Orienteering
- Sub-strands: 1.1 Handball; 1.2 Baseball5; 1.3 Table Tennis; 1.4 Hockey; 2.1 Long Jump: Hang and Hitch kick techniques; 2.2 Triple Jump; 2.3 High Jump; 2.4 Pole Vault; 3.1 Map Reading skills; 3.2 Navigation skills
- Check: the design gives no lesson counts in a readable form.

#### Sports and Recreation ([design](https://drive.google.com/file/d/1s2CkgXcxSyi_8iLmrj3Z-8yb7Crqmf6B/preview))

- Strands: 1.0 Health and Fitness; 2.0 Coaching; 3.0 Officiating
- Sub-strands: 1.1 Sports and Society; 1.2 Fitness training methods, Interval training, Circuit training, Fartlek training; 1.3 Principles of Training; 1.4 Aerobics; 1.5 Recreation and Wellness; 1.6 Injuries in Sports and Recreation; 2.1 Basic Training Methods; 2.2 Risk Management in Sports; 2.3 Organisation of Sports and Recreation Activities; 2.4 Competition Formats in Sports; 2.5 Tactical Skills in Athletics II; 2.6 Formations in Games II; 2.7 Talent Selection and Nurturing; 3.1 Code of Conduct for Officials; 3.2 Officiating Games II; 3.3 Officiating Field Events II
- Check: the design gives no lesson counts in a readable form.

#### Theatre and Film ([design](https://drive.google.com/file/d/1l9_K6XK772Hq6DHiknbHEJ58FxCMzrAr/preview))

- Strands: 1.0 Creating; 2.0 Production; 3.0 Theatre, Film and Society
- Sub-strands: 1.1 Introduction to Film; 1.2 Writing Fictional Film; 1.3 Documentary Film Writing; 1.4 Pre-production; 2.1 Acting for Film; 2.2 Film Directing; 2.3 Design in Film; 3.1 Film Judging; 3.2 Film and Community
- Check: the design gives no lesson counts in a readable form.

#### Arabic ([design](https://drive.google.com/file/d/1AFVkFewW3BHo2VgBAZMxzWXpy9NXLTTc/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands (partly read): 1.1 Active Listening; 1.2 Phonological Awareness; 1.3 Speaking Fluency; 1.4 Imitative speaking; 1.5 Conversational skills; 1.6 Selective Listening; 2.3 Reading for Comprehension; 2.4 Intensive Reading: Short Stories; 2.5 Reading for Comprehension; 3.1 Guided Writing; 3.4 Social Writing (emails, recipes, advertisements, posters); 3.6 Functional Writing: Formal Letters
- Check: the design gives no lesson counts in a readable form.

#### French ([design](https://drive.google.com/file/d/1G_dNRvQvEUo1onD-sKqrk_MUwUnFgcDJ/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands: 1.1 Listening for information; 1.2 Reading for information; 1.3 Process writing; 1.4 Grammar: Sentence construction; 1.5 Listening for Comprehension; 1.6 Persuasive speaking; 2.1 Reading for Information; 2.2 Reading for Comprehension; 2.3 Analytical Reading; 2.4 Reading for Comprehension; 2.5 Reading for Information; 2.6 Reading for Fluency; 3.1 Process Writing; 3.2 Creative Writing; 3.3 Descriptive Writing; 3.4 Guided Writing; 3.5 Imaginative Writing; 3.6 Functional Writing; 4.1 and 4.2 Sentence Construction; 4.3 Modal Verbs; 4.4 Preposition à with definite articles and parts of the body; 4.5 Making Comparison; 4.6 Conjugation
- Check: the design gives no lesson counts in a readable form; 1.1 to 1.4 look like a theme's skills read as strand 1, so check the design.

#### German ([design](https://drive.google.com/file/d/12frWRaYABu0A_LnOHIeBa9yacETfxgpk/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands (partly read): 1.1 Listening comprehension; 1.3 Listening for details, Conversational skills; 1.5 Fluency, Critical listening; 2.1 Intensive Reading, Skimming; 2.2 Extensive reading, Scanning; 2.3 Reading for comprehension; 2.4 Intensive reading; 2.5 Reading comprehension; 3.1 Descriptive Writing; 3.2 Expository writing; 3.3 Persuasive writing; 3.4 Creative writing; 3.5 Descriptive writing; 4.1 read as "Listening for gist": check the design
- Check: the design gives no lesson counts in a readable form.

#### Mandarin Chinese ([design](https://drive.google.com/file/d/15cv0IYwew_MhZw9_CJLEAhzADaWHZTPP/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands (partly read): 2.6 Silent Reading; 3.6 Creative Writing; 4.6 Word Classes: the 把 sentence structure (S + 把 + O + V)
- Check: not machine-readable in full; read the design.

#### Business Studies ([design](https://drive.google.com/file/d/1l7zGw0k_uFDMmMYc62pXOmCTAY03EO8a/preview))

- Strands: 1.0 Business and Its Environment; 2.0 Financial Records in Business; 3.0 Business and Money Management; 4.0 Government and Global Influence in Business
- Sub-strands: 1.1 Types of Business Ownership; 1.2 Methods of Price Determination; 1.3 Entrepreneurship; 1.4 Procurement; 1.5 Marketing; 2.1 The Ledger; 2.2 Trial Balance; 2.3 Cash Books; 3.1 Savings and Investments; 3.2 Financial Markets; 4.1 Public Finance; 4.2 Consumer and Investor Protection; 4.3 Financial Regulators in Business; 4.4 Economic Planning and Development in Kenya; 4.5 International Trade
- Check: the design gives no lesson counts in a readable form.

#### Community Service Learning ([design](https://drive.google.com/file/d/1bLrkKq-wn2csEEaCcDnvYmEtamU6rWlb/preview))

- Strands: 1.0 Citizenship; 2.0 Life Skills Education; 3.0 Action Research; 4.0 Social Entrepreneurship
- Sub-strands: 1.1 Civic Dialogue; 1.2 Advocacy in the School Community; 1.3 Leadership Development; 1.4 Intercultural Competence; 2.1 Nurturing Empathy; 2.2 Negotiation Skills; 2.3 Building Consensus; 3.1 Problem Identification Process; 3.2 Implementation and Reflection; 4.1 Social Enterprise Development; 4.2 Social Enterprise Promotion; 4.3 Social Enterprise Management
- Check: the design gives no lesson counts in a readable form.

#### Geography ([design](https://drive.google.com/file/d/1flRaApTl8ZYW4xFKnbRKatFzJpRuT6yi/preview))

- Strands: 1.0 Practical Geography; 2.0 Natural Systems and Processes; 3.0 Human and Economic Activities
- Sub-strands: 1.1 Map Reading and Interpretation; 1.2 Elementary Surveying; 1.3 Statistical Methods; 2.1 Weather; 2.2 Climate; 2.3 Vegetation; 2.4 Weathering; 2.5 Mass Wasting; 2.6 Soils; 3.2 Wildlife; 3.3 Tourism; 3.4 Transport and Communication (3.1 not read)
- Check: the design gives no lesson counts in a readable form.

#### History and Citizenship ([design](https://drive.google.com/file/d/1vCrTIPSFiFy2G8Jho3_yQ5pxut1_SUVx/preview))

- Strands: 1.0 Themes in Kenyan History and Citizenship; 2.0 Themes in African History and Citizenship; 3.0 Themes in World History and Citizenship; 4.0 Themes in Contemporary History and Citizenship
- Sub-strands: 1.1 Critical issues in Kenyan History and Citizenship; 1.2 Political, Economic and Social organisations in Kenya in the 20th Century; 1.3 Kenyans' Response to Colonialism; 1.4 Public resources in the Constitution of Kenya (2010); 1.5 Major social developments and challenges in Kenya since independence; 1.6 Structure and functions of the County governments of Kenya; 1.7 Internal Security in Kenya; 2.1 Human Developments in Africa; 2.2 African Civilisations in South and Central Africa; 2.3 Colonial Administration in Africa; 2.4 Political developments and challenges in independent Africa; 2.5 Internal conflicts in Africa (intra-state wars and regional conflicts); 3.1 The French Revolutions; 3.2 Aligned and Non-Aligned Movements from 1970 to 2020; 3.3 International Instruments of Human Rights; 3.4 Global diversity; 3.5 The 2nd Generation of Industrial revolution; 4.1 Conflict, Transformation and Peace; 4.2 Peace and conflict transformation; 4.3 Inclusivity and Interdependence
- Check: the design gives no lesson counts in a readable form.

#### English ([design](https://drive.google.com/file/d/1ulacCjI0LBvJpJg86pAYeZnItS5HL-lV/preview))

- Organised by themes (read: 3.0 Artificial Intelligence in Education; 9.0 Budgets and Spending Money Wisely), each with listening and speaking, reading, grammar in use and writing.
- Sub-strands: 1.1.1 Extensive Listening; 1.1.2 Etiquette and Pronunciation; 1.2.1 Reading Fluency; 1.3.1 Word Classes: Nouns and Pronouns; 1.4.1 Sentence Skills: Sentence fluency; 2.1.1 Critical Listening; 2.1.2 Conversational Skills; 2.2.1 Extensive Reading: non-literary text; 2.3.1 Word Classes: Main and auxiliary verbs; 2.4.1 Mechanics of Writing: Spelling; 3.1.1 Intensive Listening: Speech; 3.1.2 Speaking Fluency: Public Speaking; 3.2.1 Extensive Reading: Print and online reference materials; 3.3.1 Word Classes: adjectives, complex prepositions; 3.4.1 Paragraphing Skills; 4.1.1 Selective Listening; 4.1.2 Conversational Skills; 4.2.1 Study Skills: Library Skills; 4.3.1 Word Classes: Determiners; 4.4.1 Mechanics of Writing: Punctuation; 5.1.1 Interactive Listening; 5.1.2 Online Discussions and Interviews; 5.2.1 Intensive Reading: Comprehension; 5.3.2 Phrases: adverb, adjective and prepositional; 5.4.1 Functional Writing: invitation card, public notice, recipe; 6.1.1 Responsive Listening; 6.1.2 Pronunciation and Enunciation; 6.2.1 Extensive Reading: Reading fluency; 6.3.1 Relative and Adverbial Clauses; 6.4.1 Creative Writing: Writing poems; 7.1.1 Critical Listening: Argumentative Text; 7.1.2 Speaking Fluency; 7.2.1 Intensive Reading: Making inferences; 7.3.1 Noun Clauses; 7.4.1 Functional Writing: Letters of inquiry, complaint and request; 8.1.1 Intensive Listening and Viewing; 8.1.2 Speaking Fluency; 8.2.1 Study skills: paraphrasing, note-making, summarising; 8.3.1 Sentences: simple, complex, compound-complex; 8.4.1 Functional Writing: survey report, agenda, notice of meeting, minutes; 9.1.1 Selective Listening; 9.1.2 Speaking Fluency: Oral Presentations; 9.2.1 Close Reading; 9.2.2 Critical Reading; 9.3.1 Sentences: Subject-verb agreement, Question tags; 9.4.1 Functional Writing: Book reviews, Synopsis
- Check: the design gives no lesson counts in a readable form.

#### Fasihi ya Kiswahili ([design](https://drive.google.com/file/d/1DYb2faY_eMCA78lsinwxSoVbiOuAuwt8/preview))

- Sub-strands (partly read): 1.1.1 Misingi ya Fasihi Simulizi: Fasihi Simulizi katika Jamii ya Sasa; 1.3.1 Utangulizi wa Bunilizi na Kazi za Kihalisia; 2.1.1 Uchanganuzi wa Hadithi: Visasili, Ngano za Usuli; 2.2.1 Uanishaji wa Mashairi ya Arudhi; 2.3.1 Uchambuzi wa Tamthilia: Maudhui, Dhamira, Wahusika; 3.1.1 Uchanganuzi wa Semi; 3.3.1 Uchambuzi wa Tamthilia: Mandhari, Muundo, Mtindo; 5.1.1 Uchanganuzi wa Mazungumzo; 6.1.1 Uchanganuzi wa Maigizo; 6.2.1 Uchambuzi wa Mashairi ya Arudhi: Muundo; 6.3.1 Uchambuzi wa Wasifu: Maudhui, Dhamira; 7.1.1 Uchanganuzi wa Hadithi: Tarihi, Kumbukumbu; 7.3.1 Uchambuzi wa Wasifu: Wahusika; 8.1.1 Uchanganuzi wa Semi: Lakabu, Misimu; 8.2.1 Uchambuzi wa Mashairi: Mtindo; 8.3.1 Uchambuzi wa Hadithi fupi: Maudhui, Dhamira, Wahusika; 9.1.1 Uchanganuzi wa Ushairi Simulizi: Maghani simulizi; 9.3.1 Uchambuzi wa Hadithi Fupi: Mandhari, Muundo, Mtindo; 10.2.1 Utunzi wa Mashairi ya Arudhi; 10.3.1 Utunzi wa Bunilizi na Kazi za Kihalisia
- Check: not machine-readable in full; read the design.

#### Indigenous Languages ([design](https://drive.google.com/file/d/1Gx6vnaH0acjs_DISFi9Y0VviAqsAYrVV/preview))

- Organised by themes. Read (partly): 1.3.1 Phrases: noun and verb phrases; 1.4.1 Functional Writing: appointment diaries and personal journals; 2.3.1 Singular and Plural Forms; 3.3.1 Phrases: Adjective phrase; 4.2.1 Reading for Comprehension; 4.3.1 Aspect: perfective, progressive; 4.4.1 Paragraphing and Essay Writing; 5.4.1 Functional Writing: Letters; 6.3.1 Word Classes: Interjections; 6.4.1 Creative Writing: Short stories; 7.1.1 Attentive Listening; 7.4.1 Functional Writing: Notice of meeting and minutes; 8.1.1 Attentive Listening: Oral Texts; 8.4.1 Creative Writing: Persuasive Essays; 9.2.1 Reading for Information; 9.3.1 Affixation; 9.4.1 Creative writing: Scripts for radio and television
- Check: not machine-readable in full; read the design.

#### Kiswahili ([design](https://drive.google.com/file/d/1yL_S9kUn2OPYo98YzUdqODT8IioOEDDX/preview))

- Organised by themes (read: 3.0 Kukuza Uwezo na Vipaji Mbalimbali; 4.0 Usalama Mahali pa Kazi). Read (partly): 1.1.1 Ufahamu wa Kusikiliza; 1.2.1 Kusoma kwa Ufasaha; 1.4.1 Aina za Maneno: Nomino, Vivumishi; 2.1.1 Matamshi Bora: /chw/ na /shw/, /jw/ na /njw/; 2.2.1 Kusoma kwa Ufahamu; 2.3.1 Uandishi wa Kiuamilifu: Barua rasmi; 2.4.1 Ngeli za Nomino; 3.2.1 Ufupisho; 3.3.1 Uandishi wa Kiuamilifu: Tawasifu; 4.1.1 Kusikiliza kwa Kupata Habari; 4.2.1 Kusoma kwa Mapana; 4.3.1 Uandishi wa Kiuamilifu: Memo; 4.4.1 Mnyambuliko wa Vitenzi; 5.2.1 Kusoma kwa Kina: Usomaji wa kurashia; 5.3.1 Uhariri wa Matini; 6.1.1 Uzungumzaji wa Papo kwa Hapo; 6.2.1 Kusoma kwa Ufasaha; 6.3.1 Uandishi wa Kiuamilifu: Ripoti; 6.4.1 Aina za Maneno: vitenzi, vielezi; 7.1.1 Kuzungumza kwa Ufasaha: Mjadala; 7.2.1 Kusoma kwa Ufahamu; 7.3.1 Uandishi wa Kiuamilifu: Hotuba; 8.1.1 Kuzungumza kwa Kushawishi; 8.2.1 Ufupisho; 8.3.1 Uandishi wa Kiubunifu: Masimulizi kutokana na methali; 9.1.1 Usikilizaji Husishi; 9.2.1 Kusoma kwa Mapana; 9.3.1 Uandishi wa Kiuamilifu: Insha fafanuzi; 10.1.1 Kusikiliza kwa Kuhakiki; 10.2.1 Kusoma kwa Kina: Usomaji wa kuduhushi; 10.3.1 Tafsiri
- Check: not machine-readable in full; read the design.

#### Literature in English ([design](https://drive.google.com/file/d/1QOVYBdQMw4vDNvFtCGt4YU0FaMCFTBaY/preview))

- Organised by themes. Read (partly): 1.3.2 Non-Fiction: Biography; 3.3.2 Non-Fiction: Biography, themes and culture; 4.3.2 Non-Fiction: Biography, life lessons and writing; 5.2.1 Appreciation of Poetry: humour, irony; 5.3.2 Non-Fiction: Personal Essay; 6.2.1 Appreciation of Poetry: Structure (rhyme scheme, meter, rhythm); 6.3.2 Non-Fiction: Personal Essay, stylistic devices and writing; 7.2.1 Appreciation of Poetry: Subject Matter; 7.3.2 Non-Fiction: Magazine Articles; 9.2.1 Appreciating poetry: themes in poems from Africa; 9.3.2 Non-Fiction: Magazine Articles, culture and contemporary issues
- Check: not machine-readable in full; read the design.

#### Biology ([design](https://drive.google.com/file/d/1JqMHCxYA2nCucmO7YEDKawQ7xr_ub1Cc/preview))

- Strands: 1.0 Cell Biology and Biodiversity; 2.0 Anatomy and Physiology of Plants; 3.0 Anatomy and Physiology of Animals
- Sub-strands: 1.1 Taxonomy I; 1.2 Ecology; 1.3 Taxonomy II; 1.4 Cell Division; 2.1 Reproduction in Plants; 2.2 Growth and Development in Plants; 2.3 Excretion in Plants; 3.1 Reproduction in Animals; 3.2 Growth and Development in Animals; 3.3 Excretion and Homeostasis in Animals
- Check: the design gives no lesson counts in a readable form.

#### Chemistry ([design](https://drive.google.com/file/d/1Xp7ws5c4_FEE84KdHw9YFEuaz1S_8xaz/preview))

- Strands: 1.0 Inorganic Chemistry; 2.0 Physical Chemistry; 3.0 Organic Chemistry
- Sub-strands: 1.1 The mole; 1.2 Non-metals; 2.1 Salts; 2.2 Gas Laws; 2.3 Reaction Rates; 3.1 Hydrocarbons
- Check: the design gives no lesson counts in a readable form.

#### Core Mathematics ([design](https://drive.google.com/file/d/10-EFHm5J8wzO8h_zzEstrBKDMeOdrrGY/preview))

- Strands: 1.0 Numbers and Algebra; 2.0 Measurements and Geometry; 3.0 Statistics and Probability; 4.0 Calculus
- Sub-strands: 1.1 Quadratic Expressions and Equations; 1.2 Irrational numbers; 1.3 Linear Inequalities; 1.4 Logarithms II; 1.5 Formulae and Variations; 1.6 Sequences and Series; 1.7 Matrices I; 2.1 Approximation and Errors; 2.2 Angle Properties of a Circle; 2.3 Commercial Arithmetic; 2.4 Circles, Chords and Tangents; 2.5 Trigonometry II; 2.6 Graphical Methods; 3.1 Permutations and combinations; 3.2 Probability II; 4.1 Functions; 4.2 Differentiation I
- Check: the design gives no lesson counts in a readable form.

#### Essential Mathematics ([design](https://drive.google.com/file/d/12E5lUfgjalNpY_YFZvSpBWjepoPmB2Oq/preview))

- Strands: 1.0 Numbers and Algebra; 2.0 Measurements and Geometry; 3.0 Statistics and Probability
- Sub-strands: 1.1 Quadratic Equations; 1.2 Matrices; 1.3 Variations; 1.4 Sequence and series; 2.1 Approximations and Errors; 2.2 Distance, time and Speed; 2.3 Commercial Arithmetic II; 2.4 Rotation; 2.5 Scale Drawing (linear scale, bearing); 3.1 Statistics II; 3.2 Probability II
- Check: the design gives no lesson counts in a readable form.

#### General Science ([design](https://drive.google.com/file/d/1vWVsPhCo-L0RIDc8IQek9f8TNXqc8XgU/preview))

- Strands: 1.0 Life Science; 2.0 Matter and Chemical Reactions; 3.0 Natural Physical Science
- Sub-strands: 1.1 Transport in Animals; 1.2 Gaseous Exchange; 1.3 Human Reproduction; 1.4 Response and Coordination; 1.5 Human Nervous System; 1.6 Sensory and Endocrine System; 2.1 Salts II; 2.2 The Mole; 2.3 Hydrocarbons; 3.1 Thin Lenses; 3.2 Newton's Laws of Motion; 3.3 Uniform Circular Motion; 3.4 Heating Effect of Current
- Check: the design gives no lesson counts in a readable form.

#### Physics ([design](https://drive.google.com/file/d/1RVLrkaBcX1ZgbSjJ3d21CaCW1A84ZDSQ/preview))

- Strands: 1.0 Mechanics and Thermal Physics; 2.0 Waves and Optics; 3.0 Electricity and Magnetism; 4.0 Environmental and Space Physics
- Sub-strands: 1.1 Fluid flow; 1.2 Linear Motion; 1.3 Projectile motion; 1.4 Dimensional analysis; 1.5 Heat Transmission; 2.1 Refraction of light; 2.2 Electromagnetic waves; 2.3 Thermionic emission and its applications; 3.1 Capacitors; 3.2 Magnetic effect of electric current; 3.3 Diodes; 4.1 Physics of wind formation; 4.2 Introduction to Rockets
- Check: the design gives no lesson counts in a readable form.

#### Christian Religious Education ([design](https://drive.google.com/file/d/1aDo9iUhoS6pVy57wTJHpRfj5BH3g565z/preview))

- Strands: 1.0 The Old Testament; 2.0 The New Testament: Journey to Jerusalem; 3.0 Church in Action; 4.0 Christian Living Today
- Sub-strands: 1.1 Methods of Bible Study; 1.2 Writing the Holy Bible; 1.3 Principles of Good Stewardship; 1.4 Conquest and settlement in Canaan; 1.5 Selected Judges (Deborah, Gideon, Samuel); 1.6 Background to Monarchy in Israel: King Saul; 1.7 Prophet Jeremiah; 2.1 True Discipleship; 2.2 The Good Samaritan; Jesus Visits Martha and Mary; 2.3 Teachings on Prayer; 2.4 God's Power over evil; 2.5 Fearless Confession Without Hypocrisy; 2.6 Material Possession and Watchfulness; 2.7 The Great Dinner for All; 2.8 The Growth of the Kingdom of God; 2.9 Retrieving the Lost; 2.10 Material Possession; 2.11 The Power of Faith; 2.12 Persistence in prayer; 2.13 The Way of Salvation; 2.14 Zacchaeus the Tax Collector; The Parable of Ten Pounds; 2.15 The First Epistle of Paul to Timothy; 3.1 The Acts of Apostles: The Early Church; 3.2 Development of Christianity in East Africa; 3.3 Growth of the Church in Kenya; 3.4 Comparative Religion: Judaism, Islam, Hinduism; 3.5 Church Doctrines (Sin and Salvation); 4.1 Healthy Male-Female Relationships; 4.2 Moral Challenges Facing the Youth Today; 4.3 Christian Approaches to Leisure; 4.4 Christian Approaches to Work; 4.5 Wealth, Money, and Poverty; 4.6 Christian Response to Modern Science and Technology; 4.7 Christian Response to Modern Medicine: Blood Transfusion
- Check: the design gives no lesson counts in a readable form.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/1qFNwG_S6YfMRq-BDGs6kescnW9wOlvI0/preview))

- Strands: 1.0 Manifestations of Paramatma; 2.0 Scriptures; 3.0 Principles of Dharma; 4.0 Cultural Practices
- Sub-strands: 1.1 Concepts of Paramatma in Sanatan/Vedic faith; 1.2 Jain faith; 1.3 Buddhist faith; 1.4 Sikh faith; 2.1 Significance of Scriptures (Sanatan, Jain, Buddhist, Sikh); 2.2 Religious Influences; 2.3 Prominent Personalities; 3.1 Core Beliefs; 3.2 Concepts of Karma; 4.1 Religious practices in the four faiths; 4.2 Social practices in the four faiths
- Check: the design gives no lesson counts in a readable form.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/1Zy9LG0TLNZDbhKGeoNRW8qkl3_Nhat60/preview))

- Strands: 1.0 Study of the Qur'an and Hadith; 2.0 Fiqh Al Ibadat Wal Muamalat; 3.0 Akhlaq (Moral Teachings); 4.0 Islamic History and Civilisation
- Sub-strands: 1.1 Translation of the Qur'an (Tarjamatul-Qur'an); 1.2 Selected Surah/Verses; 1.3 Ulum al-Hadith: Contemporary collections of Hadith; 1.4 Selected Hadith (justice, leadership, honouring guests); 2.1 Secondary sources of Sharia; 2.2 Ijtihad; 2.3 Founders of schools of jurisprudence; 2.4 Islamic finance; 2.5 The Institution of Waqf; 2.6 Care for the orphans; 3.1 Virtues; 3.2 Prohibitions in Islam; 4.1 Abbasid Dynasty; 4.2 Fatimid Dynasty; 4.3 Islam in Africa: Egypt, Nigeria; 4.4 Influence of Islam in Africa; 4.5 Muslim Scholars
- Check: the design gives no lesson counts in a readable form.

#### Aviation ([design](https://drive.google.com/file/d/1Swtk3kfN82r8EPdV4VZOc2Y8_0FiMdo1/preview))

- Strands: 1.0 Foundations of Aviation; 2.0 Aircraft Basic Construction; 3.0 Flight Operations; 4.0 Airport Operations
- Sub-strands: 1.1 Airfield Safety; 1.2 Hangar Safety; 2.1 Aircraft Structures; 2.2 Aircraft Propulsion; 2.3 Aircraft Related Drawing: Orthographic Projection; 3.1 Aircraft Flight Controls; 3.2 Flight Instruments; 3.3 Navigation; 4.1 Terminal Operations; 4.2 Ramp services
- Check: the design gives no lesson counts in a readable form.

#### Building Construction ([design](https://drive.google.com/file/d/1Oy5eGKsV7gGzMMU7kHhZ7LwHpRshPuXu/preview))

- Strands: 1.0 Foundation of Building Construction; 2.0 Related Drawing; 3.0 Building Construction Processes; 4.0 Building Services
- Sub-strands: 1.1 Construction Hand Power Tools; 1.2 Construction Plant; 1.3 Site Organisation; 1.4 Appropriate Technology in Building; 2.1 Orthographic Projection; 2.2 Computer Aided Drawing (CAD); 3.1 Masonry Superstructure Walling; 3.2 Timber Superstructure Walling; 3.3 Wall Openings; 3.4 Scaffolding; 3.5 Roof Construction; 3.6 Doors; 3.7 Windows; 4.1 Domestic Water Supply; 4.2 Sanitary Appliances; 4.3 Drainage Systems; 4.4 Building Construction Project
- Check: the design gives no lesson counts in a readable form.

#### Electricity ([design](https://drive.google.com/file/d/1D1omnXw9u2KIYHGbxs7m1kjoZ9O7J0H5/preview))

- Strands: 1.0 Fundamentals of Electricity; 2.0 Electrical Machines; 3.0 Electrical Installation; 4.0 Electronics
- Sub-strands: 1.1 Single Phase AC Circuits; 1.2 Orthographic Projection; 1.3 Electrical Diagrams; 2.1 Measuring Instruments; 2.2 DC Generators; 2.3 Single Phase AC Generators; 3.1 Wiring Systems and Regulations; 3.2 Earthing and Excess Current Protection; 3.3 Inspection and Testing; 4.1 Power Supplies; 4.2 Single Stage Bipolar Junction Transistor (BJT) Amplifier; 4.3 Introduction to Digital Electronics; 4.4 Project Identification
- Check: the design gives no lesson counts in a readable form.

#### Marine and Fisheries Technology ([design](https://drive.google.com/file/d/10Nir4B0MA8VbV9nZg99liydb0l8vAf5k/preview))

- Strands: 1.0 Fish Biology and Ecology; 2.0 Aquaculture; 3.0 Capture Fisheries
- Sub-strands: 1.1 Fish Taxonomy; 1.2 Fish Physiology; 2.1 Fish cage; 2.2 Fish Harvesting and Post-Harvest Handling; 2.3 Fish Value Addition; 2.4 Fish Marketing; 3.1 Fundamentals of Fisheries Management; 3.2 Fishing gears and Methods
- Check: the design gives no lesson counts in a readable form.

#### Media Technology ([design](https://drive.google.com/file/d/11DdWMqmo0TNawArGPc_3UdaWNFS9k09E/preview))

- Strands: 1.0 Media Content Creation; 2.0 Media Components; 3.0 Media Entrepreneurship
- Sub-strands: 1.1 Fundamentals of Emerging Media Technology; 1.2 Pre-production; 1.3 Production; 1.4 Post-production; 2.1 Photography; 2.2 Digital Video Production; 2.3 Audio Production; 3.1 Media ownership and management
- Check: the design gives no lesson counts in a readable form.

#### Metalwork ([design](https://drive.google.com/file/d/1UMtvORnVoqqHs97JtDhGxieJACNY3RXf/preview))

- Strands: 1.0 Fundamentals of Metalwork; 2.0 Tools and materials in Metalwork; 3.0 Related drawing in Metalwork; 4.0 Metal Joining and Finishing Processes
- Sub-strands: 1.1 Workshop planning and organization; 1.2 Fire and Fire Fighting; 2.1 Precision measuring tools; 2.2 Machine tools; 2.3 Alloy steels; 2.4 Project; 3.1 Surface development; 4.1 Soft Soldering; 4.2 Brazing; 4.3 Manual Metal Arc Welding; 4.4 Project
- Check: the design gives no lesson counts in a readable form.

#### Power Mechanics ([design](https://drive.google.com/file/d/1PT_oNIJ2jgty03vZ067f8YhMNPUtLCQM/preview))

- Strands: 1.0 not read; 2.0 Related Technical Drawing; 3.0 Vehicle Systems; 4.0 Engines
- Sub-strands (suggested lessons): 1.1 Principles of Power Mechanics (6); 1.2 Health and safety in Power Mechanics work environment (6); 1.3 Metalwork processes in power mechanics (5); 1.4 Properties and Application of Materials in Power Mechanics (8); 1.5 Project (20); 2.1 Isometric projection; 2.2 Orthographic projection; 2.3 Limits, fits and tolerance; 2.4 ISO Thread forms; 3.1 Braking system (10); 3.2 Suspension system (15); 3.3 Steering system (10); 3.4 Soldering in Vehicle systems (10); 4.1 Engine systems (15); 4.2 Four-stroke petrol engine (15); 4.3 Two-stroke petrol engine (15); 4.4 Petrol fuel Systems (10)
- Check: read lessons add up to 145 without strand 2's counts; Senior designs state no yearly total, so this cannot be checked.

#### Woodwork ([design](https://drive.google.com/file/d/1B0-eesVyrLVg8bxBU5NDEVLTIZYsjnqn/preview))

- Strands: 1.0 Foundations of Woodwork; 2.0 Materials; 3.0 Timber processes and products; 4.0 Related drawings
- Sub-strands: 1.1 Trends in woodwork; 1.2 Health and Safety in the Workshop; 1.3 Portable Power Tools; 1.4 Woodworking Machines; 2.1 Timber Defects; 2.2 Manufactured boards; 3.1 Mass Production of timber Items; 3.2 Finishing; 3.3 Project Activity: Furniture Item; 4.1 Orthographic Drawing; 4.2 Detailed drawing
- Check: the design gives no lesson counts in a readable form.

### Grade 12 (Senior School)

#### Agriculture ([design](https://drive.google.com/file/d/1gfH3cDl2282221lDeCgFHmdNhLhr6U2t/preview))

- Strands: 1.0 Crop Production; 2.0 Animal Production; 3.0 Agricultural Technologies and Entrepreneurship
- Sub-strands: 1.1 Soil Erosion Control: cut-off drains, terraces, gabions; 1.2 Ornamental Cropping; 1.3 Crop Protection: Disease Control; 1.4 Forage Crops: types, growing, ensiling; 2.1 Livestock Nutrition; 2.2 Animal Breeding; 2.3 Animal Health: Disease Control; 2.4 Non-conventional Livestock and Companion Animals; 3.1 Urban and Peri-urban Agriculture; 3.2 Powered Agricultural Implements; 3.3 Agricultural Biotechnology; 3.4 Agribusiness Accounts: balance sheet, profit and loss account; 3.5 Business and Career Opportunities in Agriculture
- Check: the design gives no lesson counts in a readable form.

#### Home Science ([design](https://drive.google.com/file/d/1VdYXsYI114EgPqnwlWJ7Dn9Jmv2Xbct-/preview))

- Strands: 1.0 Food and Nutrition; 2.0 Home Management; 3.0 Clothing and Textiles
- Sub-strands: 1.1 Meals for Special Occasions; 1.2 Convenience Foods; 1.3 Pastry Making; 1.4 Yeast Products; 1.5 Careers in Food and Nutrition; 2.1 Care of the Home: Exterior Environment; 2.2 Consumer Protection; 2.3 Special Treatment in Laundry Work; 2.4 Ventilation and Lighting; 2.5 Maternal Health Care; 2.6 Child Health Care; 2.7 Careers in Home Management; 3.1 Clothing Construction Processes: Facings; 3.2 Clothing Construction Processes: Collars; 3.3 Clothing Construction Processes: Sleeves and Cuffs; 3.4 Garment Design and Sketching; 3.5 Entrepreneurship in Clothing and Textiles
- Check: the design gives no lesson counts in a readable form.

#### Computer Studies ([design](https://drive.google.com/file/d/1cHrNaL3KqtunkI5TIo_2Cw_CDrcP9JgW/preview))

- Strands: 1.0 Foundation of Computer Studies; 2.0 Computer Networking; 3.0 Software Development
- Sub-strands: 1.1 Emerging Technologies; 1.2 Artificial Intelligence (AI) Concepts; 1.3 Artificial Intelligence (AI) Implications and Ethics; 1.4 Robotics; 1.5 Data Analysis and Visualisation; 1.6 Career Opportunities; 1.7 Professional Ethics and Legal Issues in Computing; 2.1 Network Troubleshooting; 2.2 Cybersecurity; 2.3 Cloud Computing; 2.4 Social and Ethical Issues in Networking; 3.1 Data structures (Arrays, Stacks and Queues); 3.2 Web Development II; 3.3 Software Development Life Cycle (SDLC); 3.4 Software Project Management
- Check: the design gives no lesson counts in a readable form.

#### Information Communication Technology ([design](https://drive.google.com/file/d/19hCnERDirl5rnMCnVOalbvLN07c58BVH/preview))

- Strands: 1.0 ICT and Society; 2.0 Productivity Tools; 3.0 Internet and Web Technologies
- Sub-strands: 1.1 Digital Citizenship; 1.2 Emerging Trends in ICT; 1.3 Artificial Intelligence; 1.4 Robotics; 2.1 Graphic Design; 2.2 Audio-Visual Creation; 3.1 Web Scripting
- Check: the design gives no lesson counts in a readable form.

#### Fine Arts ([design](https://drive.google.com/file/d/1lQHo9l_ZdbsOl_a6OsO82OpoyA9o3DYb/preview))

- Strands: 1.0 Picture Making Techniques (2D Art); 2.0 not read (its sub-strands are on multimedia arts); 3.0 Indigenous Crafts (3D Art)
- Sub-strands: 1.1 Drawing; 1.2 Painting; 1.3 Mosaic; 2.1 Graphic Design (Cartoon and Comic strip); 2.3 Photography (2.2 not read); 2.4 Fabric Decoration: Batik and Discharge Techniques; 2.5 Fabric Decoration: Appliqué; 3.1 Pottery and Ceramics; 3.2 Sculpture (Construction and Assemblage); 3.3 Weaving and Basketry; 3.4 Art Appreciation
- Check: the design gives no lesson counts in a readable form.

#### Music and Dance ([design](https://drive.google.com/file/d/1_HKWsDxTc60lFusFbbuN5IufZiqEapZN/preview))

- Strands: 1.0 Foundations of Music and Dance; 2.0 Performing; 3.0 Critical Appreciation
- Sub-strands: 1.1 Foundations of Music and Dance; 1.2 Rhythm; 1.3 Instrumental Transposition; 1.4 Setting Text to Music; 1.5 Four-Part Harmony; 1.6 Music Notation Software; 1.7 Dance Production; 2.1 Contemporary Songs from Kenya; 2.2 Western Ensembles; 2.3 Kenyan-Western Instrumental Ensembles; 2.4 Western Musical Instruments (Solo); 2.5 Contemporary Dances from the Rest of the World; 3.1 Kenyan Contemporary Songs; 3.2 Classical Music (Romantic to Present); 3.3 Music and Dance Industry
- Check: the design gives no lesson counts in a readable form.

#### Physical Education ([design](https://drive.google.com/file/d/1OzK78HR9l2jE3lx2fsVZNTviwBxtwrb3/preview))

- Strands: 1.0 Games; 2.0 Athletics; 3.0 Outdoor Education: Hiking
- Sub-strands: 1.1 Volleyball; 1.2 Rugby; 1.3 Swimming; 2.1 Javelin throw; 2.2 Discus; 2.3 Shot put; 2.4 Steeplechase; 3.1 Overview of Hiking; 3.2 Hiking Techniques; 3.3 Environmental Awareness and Ethics
- Check: the design gives no lesson counts in a readable form.

#### Sports and Recreation ([design](https://drive.google.com/file/d/1imCyMeOYWYoV0ZvustqxwN5xIU08EwKU/preview))

- Strands: 1.0 Health and Fitness; 2.0 Coaching; 3.0 Officiating
- Sub-strands: 1.1 Exercise and Nutrition Requirement; 1.2 Principles of training: Specificity, Overload and Progression; 1.3 Injuries in Sports and Recreation; 2.1 Basic Elements of Sports Coaching; 2.2 Management of Sports and Recreation Activities; 2.3 Team Management; 2.4 Tactical Skills and Formations; 2.5 Talent Exposure and Monetization; 3.1 Game Officials; 3.2 Officiating Athletics III; 3.3 Officiating Games III; 3.4 Ethical Issues in Sports and Recreation
- Check: the design gives no lesson counts in a readable form.

#### Theatre and Film ([design](https://drive.google.com/file/d/1DShWBYhePIV9hvLrDXpYbr-PnesyVFEe/preview))

- Strands: 1.0 Creating; 2.0 Production; 3.0 Theatre, Film and Society
- Sub-strands: 1.1 Adaptation in Theatre and Film; 2.1 Performing in Theatre and Film; 2.2 Directing in Theatre and Film; 2.3 Design in Theatre and Film; 2.4 Project (either Theatre or Film); 3.1 Theatre and Film Management; 3.2 Policy and Ethics in Theatre and Film
- Check: the design gives no lesson counts in a readable form.

#### Arabic ([design](https://drive.google.com/file/d/1BSA2Osc8jUbldCkOi2oVUrqjbqwftkTV/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands (partly read): 1.1 Intensive Listening; 1.2 Listening for information; 1.3 Conversational Skills: Etiquette; 1.4 Public Speaking; 1.5 Conversational Skills: Interviews; 1.6 Attentive Listening: Translation and Transcription; 2.2 Reading Fluency; 2.3 Reading for Information; 2.5 Study Skills: The Reading Process; 2.6 Extensive Reading; 3.1 Mechanics of Writing: Arabic Calligraphy; 3.2 Social Writing: congratulatory, condolence and thank-you notes; 3.3 Functional Writing: minutes, filling in forms; 3.4 Creative Writing: Poems; 3.5 Narrative and Dramatic Writing: Stories and Skits; 3.6 Professional and Business Writing: CV, simple business proposal; 4.2 Types of Sentences: Compound and Complex; 4.3 Sentence Structure; 4.5 Al mu'raab wal mabnii (declinable and indeclinable); 4.6 Active and Passive Verbs
- Check: the design gives no lesson counts in a readable form.

#### French ([design](https://drive.google.com/file/d/1BfpLyRc59spHCU4mZsKzkC0bL971PbZf/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands: 1.1 Critical Listening; 1.2 Reading for information; 1.3 Descriptive writing; 1.4 Language structures; 1.5 Informative Speaking; 1.6 Persuasive Speaking; 2.1 and 2.3 Reading for information; 2.2 Reading for Comprehension; 2.4 Critical Reading; 2.5 Extensive Reading; 2.6 Reading for vocabulary; 3.1 and 3.3 Descriptive writing; 3.2 and 3.5 Expository writing; 3.4 Process Writing; 3.6 Persuasive writing; 4.1 to 4.6 Language structures
- Check: the design gives no lesson counts in a readable form; 1.1 to 1.4 look like a theme's skills read as strand 1, so check the design.

#### German ([design](https://drive.google.com/file/d/1Pu5GNNUPcIlzjWJJw_9xcEhbtZc3sXcR/preview))

- Strands: 1.0 Listening and Speaking; 2.0 Reading; 3.0 Writing; 4.0 Grammar
- Sub-strands (partly read): 1.1 Listening for information, Conversational Skills; 1.2 Listening for Information, Public speaking; 1.3 Active listening, Public speaking; 1.6 Listening for details, Presentation skills; 2.1 Reading for details; 2.2 Reading for Comprehension; 2.3 Extensive reading; 3.2 Persuasive Writing; 4.6 Adjectives: Declension of Adjectives, Genitive
- Check: not machine-readable in full; read the design.

#### Mandarin Chinese ([design](https://drive.google.com/file/d/1yY1qP3wERDlVCojRgg2XGpQyZ4oDeQzR/preview))

- Organised by themes. Read (partly): 1.2.1 Reading Fluency; 1.3.1 Functional Writing: Invitation cards; 2.1.1 Listening for Details; 2.2.1 Reading Aloud; 3.1.1 Listening for Information; 3.2.1 Extensive Reading; 3.3.1 Functional Writing: Itinerary; 5.3.1 Functional Writing: Curriculum Vitae; 6.1.1 Listening for Comprehension; 6.2.1 Silent Reading; 6.3.1 Creative Writing; 6.4.1 Sentence Structures: the 把 sentence structure (S + 把 + O + V)
- Check: not machine-readable in full; read the design.

#### Business Studies ([design](https://drive.google.com/file/d/15pl2sGv6-x3hYyZPrn0QavTz0toPXZ9h/preview))

- Strands: 1.0 Business and its Environment; 2.0 Financial Records in Business; 3.0 Business and Money Management; 4.0 Government and Global Influence in Business
- Sub-strands: 1.1 Types of Business Ownership; 1.2 Networking in Business; 1.3 Entrepreneurship; 1.4 Marketing; 2.1 Income Statement; 2.2 Statement of Financial Position; 2.3 Cash Flow Statement; 2.4 End-of-Year Adjustments; 3.1 Insurance; 3.2 Foreign Exchange Markets; 3.3 Money Markets; 4.1 Public Finance; 4.2 Inflation; 4.3 Economic Integration; 4.4 National Income
- Check: the design gives no lesson counts in a readable form.

#### Community Service Learning ([design](https://drive.google.com/file/d/1V0UL6mPGkAI8GhwVyaphU0uEbnK6vm8n/preview))

- Strands: 1.0 Citizenship; 2.0 Life Skills Education; 3.0 Action Research; 4.0 Social Entrepreneurship
- Sub-strands: 1.1 Advocacy in the Community; 1.2 Leadership Development; 2.1 Building Resilience; 2.2 Support Systems; 2.3 Making Important Choices; 3.1 Problem Validation; 3.2 Implementation and Reflection; 4.1 Social Enterprise Evaluation; 4.2 Social Enterprise Innovation; 4.3 Social Enterprise Exhibition
- Check: the design gives no lesson counts in a readable form.

#### Geography ([design](https://drive.google.com/file/d/1hNjIpVt41AJhUO8y8LN0dwJYQX6IHoLa/preview))

- Strands: 1.0 Practical Geography; 2.0 Natural Systems and Processes; 3.0 Human and Economic Activities
- Sub-strands: 1.1 Map Reading and Interpretation; 1.2 Statistical Methods; 1.3 Elementary Surveying; 2.1 Action of wind and water in arid areas; 2.2 Lakes; 2.3 Oceans, Seas and Coasts; 2.4 Underground Water; 2.5 Karst Scenery; 2.6 Glaciation; 3.1 Fishing; 3.2 Trade; 3.3 Settlement and urbanisation
- Check: the design gives no lesson counts in a readable form.

#### History and Citizenship ([design](https://drive.google.com/file/d/1tPOlPbfa8ePIYSQq5v9vwMUI1zpiRz9R/preview))

- Strands: 1.0 Themes in Kenyan History and Citizenship; 2.0 Themes in African History and Citizenship; 3.0 Themes in World History and Citizenship; 4.0 Themes in Contemporary History and Citizenship
- Sub-strands: 1.1 Critical Issues in Kenyan History and Citizenship; 1.2 Contemporary migrations, settlements and expansion in Kenya; 1.3 Colonialism in Contemporary Society; 1.4 Major Economic developments and challenges in Kenya since independence; 1.5 The Constitutional implementation challenges and remedies; 1.6 Structure and functions of the National Government of Kenya; 1.7 External security in Kenya; 2.1 Human developments in Africa; 2.2 African Civilisations; 2.3 Social, Economic and Political changes during the colonial period; 2.4 Social and Economic challenges and reforms in post-independent Africa; 2.5 Conflict Resolutions in Independent Africa; 3.1 The Russian Revolution; 3.2 International organisations (United Nations, BRICS Plus); 3.3 International Conventions on Human rights for special groups; 3.4 African Diaspora; 4.1 The 4th Generation of Industrial Revolution; 4.2 Peace and conflict transformation at the global level; 4.3 Kenyan innovations and their adoption in other countries
- Check: the design gives no lesson counts in a readable form.

#### English ([design](https://drive.google.com/file/d/1rvmzyo9hhzUfhKdoGSyAXVXz4eLrdPAe/preview))

- Organised by themes, each with listening and speaking, reading, grammar in use and writing.
- Sub-strands: 1.1.1 Extensive Listening; 1.1.2 Speaking Etiquette; 1.2.1 Reading Fluency: Argumentative texts; 1.3.1 Word Classes: nouns and pronouns; 1.4.1 Sentence Skills: Sentence Fluency; 2.1.1 Critical Listening; 2.1.2 Conversational Skills; 2.2.1 Extensive Reading; 2.3.1 Word Classes: auxiliary and main verbs, phrasal verbs; 2.4.1 Mechanics of Writing: Spelling; 3.1.1 Intensive Listening; 3.1.2 Speaking Fluency; 3.2.1 Extensive Reading: Reference materials; 3.3.1 Word Classes: Adjectives, words used as prepositions and adverbs; 3.4.1 Paragraphing Skills; 4.1.2 Speaking: Conversation Skills and Pronunciation (4.1.1 not read); 4.2.1 Study Skills: Library Skills, evaluating sources; 4.3.1 Word Classes: Determiners; 4.4.1 Mechanics of Writing: Punctuation; 5.1.1 Interactive Listening; 5.1.2 Conversational Skills; 5.2.1 Intensive Reading: Comprehension Strategies; 5.3.1 Word Classes: Adverbs of frequency and duration; 5.4.1 Functional Writing: Inventory, Condolence note, Headline language; 6.1.1 Responsive Listening; 6.1.2 Speaking Fluency; 6.2.1 Reading Fluency; 6.3.1 Clauses: relative and adverbial; 6.4.1 Creative Writing: playlets; 7.1.1 Critical Listening; 7.1.2 Speaking Fluency; 7.2.1 Intensive Reading: Reading Comprehension; 7.3.1 Noun Clauses; 7.4.1 Functional Writing: recommendation letters, job application letter, curriculum vitae; 8.1.1 Intensive Listening; 8.1.2 Speaking Fluency; 8.2.1 Study Skills: SQ4R, note-making, paraphrasing, summarising; 8.3.1 Clause Patterns and Sentence Types; 8.4.1 Expository and Argumentative Essays; 9.1.1 Selective Listening; 9.1.2 Speaking Fluency: Oral presentations; 9.2.1 Close Reading; 9.2.2 Critical Reading; 9.3.1 Sentence types and subject-verb agreement; 9.3.2 Subject-verb agreement with relative pronouns; 9.4.1 Functional Writing: Blog posts and articles; 9.4.2 Making writing lively
- Check: the design gives no lesson counts in a readable form.

#### Fasihi ya Kiswahili ([design](https://drive.google.com/file/d/1o4Kc4k5ORvr6mCmVqhmOvjpUir6l0Dev/preview))

- Read (partly): 1.3.1 Bunilizi, Historia na Utamaduni; 2.1.1 Uchanganuzi wa Hadithi: Ngano za mtanziko; 6.2.1 Muundo wa Mashairi Huru; 7.1.1 Uchanganuzi wa Hadithi: Hadithi ya nasabu; 7.3.1 Uchambuzi wa Wasifu: Mtindo; 9.1.1 Uchanganuzi wa Ushairi Simulizi: Ngonjera; 10.2.1 Utunzi wa Mashairi: Mashairi huru
- Check: not machine-readable in full; read the design.

#### Indigenous Languages ([design](https://drive.google.com/file/d/1-TWlDcKyixt8op9MO6GEea28GL2l1DRE/preview))

- Organised by themes (read: 9.0 Technology and Development). Read (partly): 1.4.1 Functional Writing: curriculum vitae, speech; 2.1.1 Oral Presentation Skills: role play and dramatisation; 2.2.1 Reading for Comprehension: post-reading activities; 2.3.1 Synonyms and Antonyms; 2.4.1 Mechanics of Writing: colon, semi-colon, bracket, ellipsis; 3.3.1 Substitution and Ellipsis; 3.4.1 Social Writing: recipes, instructions; 4.3.1 Subject-verb Agreement; 5.2.1 Reading Fluency: Plays; 5.3.1 Sentence Structure: active and passive voice, direct and indirect speech; 5.4.1 Functional Writing: filling in forms, report writing; 6.3.1 Idiomatic Expressions; 6.4.1 Creative Writing: poems, skits; 7.1.1 Attentive Listening: summarising, paraphrasing, translation; 7.3.1 Determiners: numerals, ordinals, quantifiers; 7.4.1 Functional Writing: company profile, business proposal; 8.1.1 Attentive Listening; 8.4.1 Creative Writing: Short autobiography; 9.3.1 Word Formation Processes: borrowing, compounding, coinage; 9.4.1 Creative Writing: Short biography
- Check: not machine-readable in full; read the design.

#### Kiswahili ([design](https://drive.google.com/file/d/1_QzsqQB8Mhm0JhXogIALTWakKDnXXqKV/preview))

- Organised by themes (read: 1.0 Maadili katika Usimamizi wa Pesa; 8.0 Mahusiano Yafaayo ya Kijinsia; 10.0 Matumizi Yafaayo ya Dawa). Read (partly): 1.1.1 Ufahamu wa Kusikiliza; 1.2.1 Kusoma kwa Ufasaha: Kifungu cha kushawishi; 2.1.1 Matamshi Bora: /sw/ na /zw/, /nz/ na /nzw/; 2.2.1 Kusoma kwa Ufahamu; 2.3.1 Uandishi wa Kiuamilifu: Baruapepe; 3.1.1 Kuzungumza kwa Kupasha Habari; 3.2.1 Ufupisho; 3.3.1 Uandishi wa Kiuamilifu: Wasifukazi; 4.1.1 Kusikiliza kwa Kupata Habari; 4.2.1 Kusoma kwa Mapana; 4.3.1 Uandishi wa Kiuamilifu: Resipe; 5.1.1 Kusikiliza kwa Kupambanua; 5.2.1 Kusoma kwa Kina: Mbinu ya kurashia; 5.3.1 Uhariri wa Matini; 6.1.1 Uzungumzaji wa Papo kwa Hapo; 6.2.1 Kusoma kwa Ufasaha: Kifungu cha hotuba; 6.3.1 Uandishi wa Kiuamilifu: Blogu; 7.1.1 Kuzungumza kwa Ufasaha: Mjadala; 7.2.1 Kusoma kwa Ufahamu; 7.3.1 Uandishi wa Kiuamilifu: Kumbukumbu; 8.1.1 Kuzungumza kwa Kushawishi; 8.2.1 Ufupisho: Kufupisha hotuba; 9.1.1 Usikilizaji Husishi; 9.2.1 Kusoma kwa Mapana; 9.3.1 Uandishi wa Kiuamilifu: Insha fafanuzi ya ulinganishi na ulinganuzi; 9.4.2 Muundo wa Sentensi: aina za vishazi; 10.1.1 Kusikiliza kwa Kuhakiki; 10.2.1 Kusoma kwa Kina: Mbinu ya kuduhushi; 10.3.1 Tafsiri
- Check: not machine-readable in full; read the design.

#### Literature in English ([design](https://drive.google.com/file/d/1OFM21rpwiexXG8LOU2Fi3mqpaoGchT5F/preview))

- Organised by themes. Read (partly): 2.2.1 Types of poems: ballad, elegy, epic, lyric; 2.3.2 Non-Fiction: Commentaries; 3.1.1 Songs and Oral poetry: Dirges and chants; 4.1.1 Modern Forms of Oral Literature: children's rhymes, urban legend, slam poetry; 5.3.2 Non-Fiction: Manifestos; 6.2.1 Appreciation of Poetry: satire, sarcasm, allegory; 6.3.1 Fiction: Anthology of Short Stories, setting, plot, character; 7.3.1 Fiction: Anthology of Short Stories, history, culture, values; 7.3.2 Non-Fiction: Blogs; 8.2.1 Appreciation of Poetry: metonymy, synecdoche, litotes
- Check: not machine-readable in full; read the design.

#### Biology ([design](https://drive.google.com/file/d/1YNHD3E0kZ55o_B2HBtcWQPKttHBA6-W1/preview))

- Strands: 1.0 Cell Biology and Biodiversity; 2.0 Anatomy and Physiology of Plants; 3.0 Anatomy and Physiology of Animals
- Sub-strands: 1.1 Genetics; 1.2 Evolution; 2.1 Response and Coordination; 2.2 Support and Movement; 3.1 Response and Coordination; 3.2 Support and Movement
- Check: the design gives no lesson counts in a readable form.

#### Chemistry ([design](https://drive.google.com/file/d/1GcLr251w5DqDlHQXTtdFy3HPdS6jWf1q/preview))

- Strands: 1.0 Inorganic Chemistry; 2.0 Physical Chemistry; 3.0 Organic Chemistry
- Sub-strands: 1.1 Industrial manufacture of inorganic chemicals; 1.2 Carbon and extraction of Metals; 2.1 Energy Changes in physical and chemical processes; 2.2 Electrochemistry; 2.3 Nuclear chemistry; 3.1 Alkanols; 3.2 Alkanoic acids; 3.3 Detergents; 3.4 Polymers
- Check: the design gives no lesson counts in a readable form.

#### Core Mathematics ([design](https://drive.google.com/file/d/1fWQgXTbmpU4jcrUeBj8LiOlvVcAJSrQP/preview))

- Strands: 1.0 Numbers and Algebra; 2.0 Measurements and Geometry; 3.0 Statistics and Probability; 4.0 Calculus
- Sub-strands: 1.1 Sets; 1.2 Binomial Expansions; 1.3 Compound Proportions, Rates of Work and Mixtures; 1.4 Linear Programming; 2.1 Matrices and Transformations; 2.2 Area Approximations: counting squares, trapezoidal rule, mid-ordinate rule; 2.3 Loci; 2.4 Three-dimensional Geometry; 2.5 Trigonometry III; 2.6 Vectors II; 2.7 Navigation; 3.1 Statistics II; 4.1 Differentiation II; 4.2 Integration
- Check: the design gives no lesson counts in a readable form.

#### Essential Mathematics ([design](https://drive.google.com/file/d/1EZY-DH1iHY8iCTg8JDf6xkaUKOPHWP2E/preview))

- Strands: 1.0 Numbers and Algebra; 2.0 Measurements and Geometry; 3.0 Statistics and Probability
- Sub-strands: 1.1 Sets; 1.2 Compound proportions, rates of work and mixtures; 1.3 Linear inequalities; 1.4 Linear programming; 2.1 Area approximations; 2.2 Vectors; 2.3 Navigation; 2.4 Commercial Arithmetic III; 3.1 Statistics III; 3.2 Probability III
- Check: the design gives no lesson counts in a readable form.

#### General Science ([design](https://drive.google.com/file/d/1sZigVO4-SD6cxio9wXcbAkPuL5u14GG0/preview))

- Strands: 1.0 Life Science; 2.0 Matter and Chemical Reactions; 3.0 Natural Physical Science
- Sub-strands: 1.1 The Ecosystems; 1.2 Cell Division; 1.3 Introduction to Genetics; 1.4 Evolution and Biodiversity; 1.5 Skeletal and Muscular System; 2.1 Carbon and its Oxides; 2.2 Alkanols, Alkanoic Acids and Esters; 2.3 Detergents; 2.4 Polymers; 2.5 Electrolysis; 3.1 Electrostatics; 3.2 Current Electricity; 3.3 Mains Electricity; 3.4 Projectile Motion; 3.5 Electromagnetic Spectrum
- Check: the design gives no lesson counts in a readable form.

#### Physics ([design](https://drive.google.com/file/d/19s1ooB6CzN5RB9hAz85T0HemYdCx3sf9/preview))

- Strands: 1.0 Mechanics and Thermal Physics; 2.0 Waves and Optics; 3.0 Electricity and Magnetism; 4.0 Environmental and Space Physics
- Sub-strands: 1.1 Dynamics; 1.2 Uniform Circular motion; 1.3 Floating and Sinking; 1.4 Quantity of Heat; 2.1 Thin lenses; 2.2 Photoelectric effect; 3.1 Electromagnetic induction; 3.2 Mains electricity; 3.3 Transistors; 4.1 Introduction to Satellites
- Check: the design gives no lesson counts in a readable form.

#### Christian Religious Education ([design](https://drive.google.com/file/d/1vljnsfI-8BBgKV7m5B3DAIpqGVh8JDc6/preview))

- Strands: 1.0 The Old Testament; 2.0 The New Testament; 3.0 Church in Action; 4.0 Christian Living Today
- Sub-strands: 1.1 Bible Study Methods: Devotional Method; 1.2 Biblical Stewardship: talents, time; 1.3 Monarchy in Israel: King David; 1.4 Monarchy in Israel: King Solomon; 1.5 Schism and Syncretism in Israel; 1.6 Restoration of Judah: Nehemiah; 1.7 Prophet Hosea; 2.1 Jesus' Ministry in Jerusalem; 2.2 James; 2.3 General Epistle: James; 3.1 Unity of Believers; 3.2 Church-State Relationship; 4.1 Moral Challenges Facing the Youth Today; 4.2 Marriage and Family; 4.3 and 4.4 Law, Order and Justice; 4.5 Modern medicine: Organ and Tissue Transplant
- Check: the design gives no lesson counts in a readable form; 2.2 and 4.4 look like repeated reads, so check the design.

#### Hindu Religious Education ([design](https://drive.google.com/file/d/1iKZKexi-iy90d5x2igJb52YKAtcLVhu_/preview))

- Strands: 1.0 Manifestations of Paramatma; 2.0 Scriptures; 3.0 Principles of Dharma; 4.0 Cultural Practices
- Sub-strands: 1.1 Practitioners of Sanatan/Vedic faith; 1.2 Practitioners of Buddhist faith; 1.3 Practitioners of Sikh faith; 1.4 Comparative Religion; 2.1 Scriptural teachings in contemporary life; 2.2 Religious communities' influence in Kenya; 2.3 Propagation of faiths; 2.4 Impact of African Traditional Religion; 3.1 Core Beliefs; 3.2 Reincarnation and re-birth; 3.3 Introduction to the Gunas; 4.1 Religious Practices in Culture across all four faiths; 4.2 Cultural Perspectives on Road Safety
- Check: the design gives no lesson counts in a readable form.

#### Islamic Religious Education ([design](https://drive.google.com/file/d/1kvaWgn6qSDD4NqCPmPyhanmI-JWNxKCD/preview))

- Strands: 1.0 Study of the Qur'an and Hadith; 2.0 Fiqh Al Ibadat wal Muamalat; 3.0 not read (its sub-strands are on Islamic values); 4.0 Islamic History and Civilisation
- Sub-strands: 1.1 Ulum al-Qur'an: Ilmu al-Tafsir (Science of Exegesis); 1.2 Ulum al-Qur'an: Science in the Qur'an; 1.3 Selected Surah: Surah Yusuf (Q. 12); 1.4 Ulum al-Hadith: Hadith Maudhu (Fabricated Hadith); 1.5 Selected Hadith: righteousness, good neighbourliness, benefit to others; 2.1 Administration of Islamic Law; 2.2 Mirath (Inheritance); 2.3 Wasiyya (Bequest); 2.4 Islamic Finance: Rah'n (Mortgage) and Takaful (Insurance); 2.5 Principles of Handling Disagreements in Islam; 2.6 Care for the elderly; 3.1 Islamic values; 3.2 Prohibitions in Islam; 3.3 Retention of Islamic values; 4.1 Shia Beliefs: Imamah, Ghaybah, Taqiyyah; 4.2 Muslim Scholars; 4.3 World Religions: Christianity, Judaism, Hinduism, African Traditional Religion
- Check: the design gives no lesson counts in a readable form.

#### Aviation ([design](https://drive.google.com/file/d/1xVmHEQWLmz0nerCxwOdE9ouq3kcjm-7j/preview))

- Strands: 1.0 Foundations of Aviation; 2.0 Aircraft Construction; 3.0 Flight Operations; 4.0 Airport Operations
- Sub-strands: 1.1 Flight Safety; 1.2 Aviation Security; 1.3 Career Opportunities in Aviation; 2.1 Aircraft Systems; 2.2 Aircraft Basic Maintenance; 2.3 Aircraft Related Drawing: Surface Development; 3.1 Aircraft Stability and Control; 3.2 Introduction to Simulated Flying; 3.3 Introduction to Unmanned Aircraft Systems (Drones); 4.1 Cargo Handling; 4.2 Aviation Entrepreneurship
- Check: the design gives no lesson counts in a readable form.

#### Building Construction ([design](https://drive.google.com/file/d/1r84vSdYuUxgv3joxvFyShSI2n1xgF0Xr/preview))

- Strands: 1.0 Foundation of Building Construction; 2.0 Related Drawing; 3.0 Building Construction Processes; 4.0 Building Services
- Sub-strands: 1.1 Building Construction Project Phase II; 1.2 Careers and Entrepreneurship in Building Construction; 2.1 Introduction to Building Drawing; 2.2 Building Drawing; 2.3 Computer Aided Drawing; 3.1 Wall Finishes; 3.2 Floor Finishes; 3.3 Ceilings; 3.4 Fixings and Fittings; 3.5 Pre-cast Concrete Products; 3.6 Building Material Schedules; 4.1 Waste Water Disposal; 4.2 Maintenance of Plumbing Systems; 4.3 Electrical Services
- Check: the design gives no lesson counts in a readable form.

#### Electricity ([design](https://drive.google.com/file/d/1QllA6XnET5CuOzLtzY6Q5Xp7wKjNk6OK/preview))

- Strands: 1.0 Fundamentals of Electricity; 2.0 Electrical Machines; 3.0 Electrical Installation; 4.0 Electronics
- Sub-strands: 1.1 Assembly Drawing; 1.2 Computer Aided Drafting and Design (CADD); 1.3 Fabrication Techniques; 1.4 Career Pathways, Career Opportunities and Entrepreneurship; 2.1 Direct Current (DC) Motors; 2.2 Single Phase Alternating Current (AC) Motors; 2.3 Single Phase Alternating Current (AC) Transformers; 3.1 Solar Photovoltaic Installation; 3.2 Lamps and Lamp Circuits; 4.1 Combinational Logic Circuits; 4.2 Home-based Automatic Systems; 4.3 Project Implementation
- Check: the design gives no lesson counts in a readable form.

#### Marine and Fisheries Technology ([design](https://drive.google.com/file/d/1pu5vXuuB0ef7Ew1mbVSTpqsJ54e-TLc4/preview))

- Strands: 1.0 Fish Biology and Ecology; 2.0 Aquaculture; 3.0 Capture Fisheries; 4.0 Marine Operations and Blue Economy
- Sub-strands: 1.1 Excretion and osmoregulation in fishes; 1.2 Buoyancy, Locomotion and Movement in Fishes; 1.3 Fish Reproduction; 1.4 Fish Ecology and Ecosystems; 2.1 Ornamental Fish culture; 2.2 Fish feeds and feeding; 2.3 Record keeping in aquaculture; 2.4 Technologies and Innovations in aquaculture; 3.1 Conservation of marine and freshwater environments; 3.2 Weather and climatic conditions in marine and freshwater; 3.3 Fishery by-products and their industrial uses; 4.1 Safety of Humans and Equipment in Marine Activities; 4.2 Safety of Humans and Equipment Undertaking Marine Activities; 4.3 Marine Resource Utilisation; 4.4 Blue Economy and Marine Entrepreneurship
- Check: the design gives no lesson counts in a readable form.

#### Media Technology ([design](https://drive.google.com/file/d/1w1pWPDnjM1lVfqXou8ZWkmwBI4a8B7xH/preview))

- Strands: 1.0 Media Content Creation; 2.0 Media Components; 3.0 Media Entrepreneurship
- Sub-strands: 1.1 Fundamentals of Emerging Media Technology; 1.2 Pre-production; 1.3 Production; 1.4 Post-production; 1.5 Project Activity (Live stream); 2.1 Photography: technology and techniques; 2.2 Digital Video Production; 2.3 Audio Production; 3.1 Media ownership and management
- Check: the design gives no lesson counts in a readable form.

#### Metalwork ([design](https://drive.google.com/file/d/1OhSGrdsU4-06mTX7bTE5Dkx9WgjRWdpA/preview))

- Strands: 1.0 Fundamentals of Metalwork; 2.0 Tools and Materials in Metalwork; 3.0 Related Drawing in Metalwork; 4.0 Metal Joining and Finishing Processes
- Sub-strands: 1.1 Career Opportunities in Metalwork; 1.2 Metalwork related businesses; 2.1 Heat treatment of steel; 2.2 Centre Lathe; 2.3 Project 1; 3.1 Assembly Drawings; 4.1 Gas Welding; 4.2 Forging; 4.3 Surface Finishing Processes; 4.4 Project 2
- Check: the design gives no lesson counts in a readable form.

#### Power Mechanics ([design](https://drive.google.com/file/d/131IL-58X4hfxxYP9_Ta3c-V9Dxuo0Qo3/preview))

- Strands: 1.0 Fundamentals of Power Mechanics; 2.0 Related Drawing; 3.0 Motor Vehicle Systems; 4.0 Engines
- Sub-strands: 1.1 Careers in Power Mechanics; 1.2 Business enterprises related to Power Mechanics; 1.3 Motor Vehicle batteries; 1.4 Management of Road Transport; 2.1 Surface Development of prisms; 2.2 Surface Development of pyramids; 2.3 Assembly drawing and Sectioning; 3.1 Electrical Systems; 3.2 Electronic systems; 3.3 Vehicle transmission systems; 3.4 Oxy-acetylene welding in motor vehicles; 4.1 Four-stroke Diesel Engine; 4.2 Two-stroke Diesel engines; 4.3 Diesel fuel systems; 4.4 Special engines
- Check: the design gives no lesson counts in a readable form.

#### Woodwork ([design](https://drive.google.com/file/d/1f9UaX2QeG1nyNpD__ASZ-V6JDMi2QuXx/preview))

- Strands: 1.0 Foundations of Woodwork; 2.0 Materials; 3.0 Timber processes and products; 4.0 Related drawings
- Sub-strands: 1.1 Occupational Information; 1.2 Emergency Management; 1.3 Entrepreneurship in Woodwork; 2.1 Blending wood with other materials; 3.1 Furniture Making; 3.2 Framed Wooden Doors and Windows; 3.3 Fittings; 3.4 Upholstery; 3.5 Project Activity; 4.1 Design in Woodwork; 4.2 Estimation of Materials
- Check: the design gives no lesson counts in a readable form.

## Before any of this goes into Maple

- **Read by machine, check by hand.** The strands and sub-strands below were read from the designs' text in Google
  Drive's viewer, page by page, and matched by their numbering (1.0 for a strand, 1.1 for a sub-strand, 1.1.1 where a
  design goes a level deeper). Where a design has a "summary of strands and sub strands" table, that table was used;
  otherwise the strand headings in the body. The **Check** line under each subject says whether the suggested lessons
  read add up to the design's own total. Treat anything without "add up" as incomplete until someone checks it
  against the design.
- **Language designs are organised by theme.** English, Kiswahili, Indigenous Language and the foreign languages
  repeat the same skills (listening and speaking, reading, grammar or language use, writing) under each theme, so a
  sub-strand number such as 4.2.1 means theme 4, skill 2, sub-strand 1. Several foreign-language designs list the
  content of each sub-strand inside its name, which the reader could not always separate.
- **Strands map to Maple as planned.** Strand to `curriculum_topic.strand`, sub-strand to `curriculum_subtopic`, per
  class (grade) and subject code. The suggested lessons can be stored as the sub-strand's suggested time; KICD's note
  that they "may be less or more depending on the context" should travel with them.
- **Term placement is Maple's to decide.** If Maple splits a year into terms, that split is a Maple scheme of work and
  must be labelled as Maple's, not KICD's.
- **Still open:** the Grade 9 CRE design; Kenya Sign Language (special needs designs); where foreign languages sit in
  the Grade 4–9 week; and Senior School lesson counts per sub-strand, which the Senior designs do not give in their
  summary tables.

## In Maple (16 Dec 2026)

Edwin asked to add these to the database and map them to the curriculum. The subjects read whole now load through
the curriculum import (`go run ./cmd/curriculum-import -set ke-cbe`, files in `api/internal/curriculum/kicd/data`):

- **How they map.** Each strand is a topic of its grade's Kenya CBE version (Upper Primary, Junior School or Senior
  School), on the grade and the Kenyan subject Maple already offers there. Each sub-strand is that topic's subtopic,
  in the design's order, with its suggested lessons (migration 00296), and a strand's periods are its sub-strands'
  lessons when the design gives them all. No strand has a term, since KICD gives none. Each design is recorded as a
  KICD source document with its link, and the note says the strands were read by machine and need checking against
  it. This is the shape the school-based assessment records (A3) already expect: a task names a strand and,
  optionally, a sub-strand of its class's subject.
- **What loaded:** 104 grade-and-subject designs, 399 strands and 1,348 sub-strands. A file is shipped only when
  every strand and sub-strand was read, both are numbered 1 to n without a gap, and, where the design states a yearly
  total, the suggested lessons add up to it. Senior designs give no lesson counts except Grade 10 Business Studies
  and Theatre and Film.
  - Grade 4: Mathematics, Science and Technology, Agriculture, Social Studies, Hindu Religious Education
  - Grade 5: Agriculture, Creative Arts, Christian Religious Education
  - Grade 6: Science and Technology, Agriculture, Creative Arts, Hindu and Islamic Religious Education
  - Grade 7: Mathematics, Integrated Science, Social Studies, Agriculture, Pre-Technical Studies, Christian and Hindu
    Religious Education
  - Grade 8: Mathematics, Integrated Science, Agriculture, Pre-Technical Studies, Christian and Hindu Religious
    Education
  - Grade 9: Mathematics, Integrated Science, Social Studies, Agriculture, Pre-Technical Studies
  - Grades 10 to 12: 23, 25 and 25 Senior subjects, every one read whole (all but those listed below)
- **Held back until checked by hand against the design** (partly read, organised by theme, or numbered so the reader
  could not separate the sub-strands):
  - English and Kiswahili (all grades), Fasihi ya Kiswahili, Literature in English,
    Indigenous Languages, Arabic, French, German and Mandarin Chinese (Grades 10 to 12)
  - Mathematics (5, 6), Science and Technology (5), Social Studies (5, 6, 8), Creative Arts (4), Creative Arts and
    Sports (7 to 9: its optional swimming sub-strands are numbered a level deeper)
  - Christian Religious Education (4, 6, 10, 11, 12; no Grade 9 design), Islamic Religious Education (4, 5, 7, 8, 9,
    10, 12), Hindu Religious Education (5, 9)
  - Core Mathematics (10), History and Citizenship (10), Geography (11), Fine Arts (12), Power Mechanics (10, 11)
- **Not loaded because Maple doesn't offer the subject at that grade:** Arabic, French, German, Indigenous Language
  and Mandarin in Grades 4 to 9 (Maple's only electives there are religious education), and Information
  Communication Technology and Physical Education in Grades 10 to 12 (not on KICD's list of pathway subjects that
  Maple follows). Adding them is a choice about what Kenyan learners may take, not a strand import.

