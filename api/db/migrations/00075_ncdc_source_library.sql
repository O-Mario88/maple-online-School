-- +goose Up
-- The NCDC source library (docs/curriculum-ncdc.md, phase N2). Every NCDC document Maple holds becomes a source of
-- its level with its kind, read against the PDFs Edwin supplied on 2026-12-07; the documents Maple still needs are
-- listed as awaited. Titles, years and ISBNs are as each document prints them. The Advanced Secondary Curriculum
-- 2025 becomes a draft version of its level with each subject's assessment constructs and papers from the 2026
-- Assessment Framework (Table 1, pp. 4–11). Maple keeps the structure, never the documents' text (NCDC copyright).
-- Re-running inserts nothing twice.

-- A source's kind, level and subject. reference: held and read, but not the level's curriculum (an Accelerated
-- Education Programme syllabus, NR1, or a superseded one, NR5); verified and awaiting keep their meaning.
ALTER TABLE curriculum_source_documents
    ADD COLUMN kind text NOT NULL DEFAULT 'syllabus' CHECK (kind IN ('framework', 'syllabus', 'assessment_framework',
        'assessment_guidelines', 'sample_items', 'prototype', 'teachers_guide', 'learners_book', 'guideline')),
    ADD COLUMN education_level_id bigint REFERENCES curriculum_educationlevel(id) ON DELETE SET NULL,
    ADD COLUMN subject_id bigint REFERENCES curriculum_subject(id) ON DELETE SET NULL,
    ADD COLUMN note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
    DROP CONSTRAINT curriculum_source_documents_status_check,
    ADD CONSTRAINT curriculum_source_documents_status_check CHECK (status IN ('verified', 'reference', 'awaiting'));

CREATE INDEX curriculum_source_documents_level ON curriculum_source_documents (education_level_id);

-- An end-of-cycle assessment: how many constructs a subject is assessed by and in how many papers.
CREATE TABLE curriculum_subject_assessments (
    version_id         bigint   NOT NULL REFERENCES curriculum_curriculumversion(id) ON DELETE CASCADE,
    subject_id         bigint   NOT NULL REFERENCES curriculum_subject(id) ON DELETE CASCADE,
    constructs         smallint NOT NULL CHECK (constructs BETWEEN 1 AND 12),
    papers             smallint NOT NULL CHECK (papers BETWEEN 1 AND 6),
    source_document_id bigint   REFERENCES curriculum_source_documents(id) ON DELETE SET NULL,
    pages              text     NOT NULL CHECK (length(pages) BETWEEN 1 AND 40),
    PRIMARY KEY (version_id, subject_id)
);

CREATE TEMP TABLE seed_sources (code text, title text, kind text, level text, subject text, year int, isbn text,
    status text, note text, authority text DEFAULT 'NCDC') ON COMMIT DROP;
INSERT INTO seed_sources (code, title, kind, level, subject, year, isbn, status, note) VALUES
  -- Lower Secondary: the framework and the twelve mainstream syllabuses held (2019)
  ('ncdc-lsc-framework-2019', 'Lower Secondary Curriculum: Curriculum Framework', 'framework', 'Lower Secondary', NULL, 2019, '978-9970-00-130-9', 'verified', ''),
  ('ncdc-lsc-agriculture-2019', 'Lower Secondary Curriculum: Agriculture Syllabus', 'syllabus', 'Lower Secondary', 'AGR', 2019, '978-9970-00-120-0', 'verified', ''),
  ('ncdc-lsc-arabic-2019', 'Lower Secondary Curriculum: Arabic Syllabus', 'syllabus', 'Lower Secondary', 'ARA', 2019, '978-9970-00-122-4', 'verified', ''),
  ('ncdc-lsc-art-design-2019', 'Lower Secondary Curriculum: Art and Design Syllabus', 'syllabus', 'Lower Secondary', 'ART', 2019, '978-9970-00-125-5', 'verified', ''),
  ('ncdc-lsc-biology-2019', 'Lower Secondary Curriculum: Biology Syllabus', 'syllabus', 'Lower Secondary', 'BIO', 2019, '978-9970-00-115-6', 'verified', ''),
  ('ncdc-lsc-chemistry-2019', 'Lower Secondary Curriculum: Chemistry Syllabus', 'syllabus', 'Lower Secondary', 'CHE', 2019, '978-9970-00-116-3', 'verified', ''),
  ('ncdc-lsc-general-science-2019', 'Lower Secondary Curriculum: General Science Syllabus', 'syllabus', 'Lower Secondary', 'GSC', 2019, '978-9970-00-129-3', 'verified', ''),
  ('ncdc-lsc-hpe-2019', 'Lower Secondary Curriculum: History and Political Education Syllabus', 'syllabus', 'Lower Secondary', 'HPE', 2019, '978-9970-00-112-5', 'verified', 'The June 2023 reissue is held and is the source (NR4).'),
  ('ncdc-lsc-ict-2019', 'Lower Secondary Curriculum: Information and Communication Technology Syllabus', 'syllabus', 'Lower Secondary', 'ICT', 2019, '978-9970-00-121-7', 'verified', ''),
  ('ncdc-lsc-nft-2019', 'Lower Secondary Curriculum: Nutrition and Food Technology Syllabus', 'syllabus', 'Lower Secondary', 'NFT', 2019, '978-9970-00-128-6', 'verified', ''),
  ('ncdc-lsc-pe-2019', 'Lower Secondary Curriculum: Physical Education Syllabus', 'syllabus', 'Lower Secondary', 'PE', 2019, '978-9970-00-117-0', 'verified', ''),
  ('ncdc-lsc-physics-2019', 'Lower Secondary Curriculum: Physics Syllabus', 'syllabus', 'Lower Secondary', 'PHY', 2019, '978-9970-00-114-9', 'verified', ''),
  ('ncdc-lsc-td-2019', 'Lower Secondary Curriculum: Technology and Design Syllabus', 'syllabus', 'Lower Secondary', 'TD', 2019, '978-9970-00-127-9', 'verified', ''),
  -- Lower Secondary: the mainstream syllabuses still needed
  ('ncdc-lsc-english-syllabus', 'Lower Secondary Curriculum: English Syllabus', 'syllabus', 'Lower Secondary', 'ENG', NULL, '', 'awaiting', 'Only the Accelerated Education Programme syllabus is held (NR1).'),
  ('ncdc-lsc-mathematics-syllabus', 'Lower Secondary Curriculum: Mathematics Syllabus', 'syllabus', 'Lower Secondary', 'MATH', NULL, '', 'awaiting', 'Only the Accelerated Education Programme syllabus is held (NR1).'),
  ('ncdc-lsc-geography-syllabus', 'Lower Secondary Curriculum: Geography Syllabus', 'syllabus', 'Lower Secondary', 'GEO', NULL, '', 'awaiting', 'Only the Accelerated Education Programme syllabus is held (NR1).'),
  ('ncdc-lsc-cre-syllabus', 'Lower Secondary Curriculum: Christian Religious Education Syllabus', 'syllabus', 'Lower Secondary', 'RE', NULL, '', 'awaiting', 'Only the Accelerated Education Programme syllabus is held (NR1).'),
  ('ncdc-lsc-ire-syllabus', 'Lower Secondary Curriculum: Islamic Religious Education Syllabus', 'syllabus', 'Lower Secondary', 'RE', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-entrepreneurship-syllabus', 'Lower Secondary Curriculum: Entrepreneurship Syllabus', 'syllabus', 'Lower Secondary', 'ENT', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-kiswahili-syllabus', 'Lower Secondary Curriculum: Kiswahili Syllabus', 'syllabus', 'Lower Secondary', 'KIS', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-literature-syllabus', 'Lower Secondary Curriculum: Literature in English Syllabus', 'syllabus', 'Lower Secondary', 'LIT', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-performing-arts-syllabus', 'Lower Secondary Curriculum: Performing Arts Syllabus', 'syllabus', 'Lower Secondary', 'PA', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-local-language-syllabus', 'Lower Secondary Curriculum: Local Language Syllabus', 'syllabus', 'Lower Secondary', 'LL', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-french-syllabus', 'Lower Secondary Curriculum: French Syllabus', 'syllabus', 'Lower Secondary', 'FRE', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-german-syllabus', 'Lower Secondary Curriculum: German Syllabus', 'syllabus', 'Lower Secondary', 'GER', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-latin-syllabus', 'Lower Secondary Curriculum: Latin Syllabus', 'syllabus', 'Lower Secondary', 'LAT', NULL, '', 'awaiting', ''),
  ('ncdc-lsc-chinese-syllabus', 'Lower Secondary Curriculum: Chinese Syllabus', 'syllabus', 'Lower Secondary', 'CHI', NULL, '', 'awaiting', ''),
  -- Lower Secondary: the Accelerated Education Programme syllabuses, held for reference (NR1)
  ('ncdc-aep-biology-2019', 'Accelerated Education Programme: Biology Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'BIO', 2019, '', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-chemistry-2019', 'Accelerated Education Programme: Chemistry Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'CHE', 2019, '', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-cre-2019', 'Accelerated Education Programme: Christian Religious Education Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'RE', 2019, '', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-english-2019', 'Accelerated Education Programme: English Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'ENG', 2019, '', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-geography-2019', 'Accelerated Education Programme: Geography Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'GEO', 2019, '978-9970-00-171-2', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-history-2019', 'Accelerated Education Programme: History Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'HPE', 2019, '978-9970-00-167-5', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-mathematics-2019', 'Accelerated Education Programme: Mathematics Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'MATH', 2019, '978-9970-00-165-1', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-physics-2019', 'Accelerated Education Programme: Physics Syllabus, Levels 1 and 2', 'syllabus', 'Lower Secondary', 'PHY', 2019, '', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-biology-2023', 'Accelerated Education Programme: Biology Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'BIO', 2023, '978-9970-494-60-6', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-chemistry-2023', 'Accelerated Education Programme: Chemistry Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'CHE', 2023, '978-9970-494-59-0', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-cre-2023', 'Accelerated Education Programme: Christian Religious Education Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'RE', 2023, '978-9970-494-61-3', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-english-2023', 'Accelerated Education Programme: English Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'ENG', 2023, '978-9970-494-58-3', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-geography-2023', 'Accelerated Education Programme: Geography Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'GEO', 2023, '978-9970-494-57-6', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-history-2023', 'Accelerated Education Programme: History Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'HPE', 2023, '978-9970-494-53-8', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-ict-2023', 'Accelerated Education Programme: ICT Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'ICT', 2023, '978-9970-494-56-9', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-mathematics-2023', 'Accelerated Education Programme: Mathematics Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'MATH', 2023, '978-9970-494-62-0', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-pe-2023', 'Accelerated Education Programme: Physical Education Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'PE', 2023, '978-9970-494-54-5', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  ('ncdc-aep-physics-2023', 'Accelerated Education Programme: Physics Syllabus, Levels 1 and 2 (Revised Edition)', 'syllabus', 'Lower Secondary', 'PHY', 2023, '978-9970-494-55-2', 'reference', 'For out-of-school learners; not the S1–S4 syllabus (NR1).'),
  -- Lower Secondary assessment: the 2022 sample items, the project-based learning guidelines, and what is awaited
  ('ncdc-lsc-sample-biology-2022', 'Sample Assessment Items for S1 and S2: Biology', 'sample_items', 'Lower Secondary', 'BIO', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-english-2022', 'Sample Assessment Items for S1 and S2: English', 'sample_items', 'Lower Secondary', 'ENG', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-general-science-2022', 'Sample Assessment Items for S1 and S2: General Science', 'sample_items', 'Lower Secondary', 'GSC', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-geography-2022', 'Sample Assessment Items for S1 and S2: Geography', 'sample_items', 'Lower Secondary', 'GEO', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-ict-2022', 'Sample Assessment Items for S1 and S2: ICT', 'sample_items', 'Lower Secondary', 'ICT', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-literature-2022', 'Sample Assessment Items for S1 and S2: Literature in English', 'sample_items', 'Lower Secondary', 'LIT', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-mathematics-2022', 'Sample Assessment Items for S1 and S2: Mathematics', 'sample_items', 'Lower Secondary', 'MATH', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-nft-2022', 'Sample Assessment Items for S1 and S2: Nutrition and Food Technology', 'sample_items', 'Lower Secondary', 'NFT', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-pe-2022', 'Sample Assessment Items for S1 and S2: Physical Education', 'sample_items', 'Lower Secondary', 'PE', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-physics-2022', 'Sample Assessment Items for S1 and S2: Physics', 'sample_items', 'Lower Secondary', 'PHY', 2022, '', 'verified', ''),
  ('ncdc-lsc-sample-td-2022', 'Sample Assessment Items for S1 and S2: Technology and Design', 'sample_items', 'Lower Secondary', 'TD', 2022, '', 'verified', ''),
  ('ncdc-lsc-pbl-guidelines-2024', 'Guidelines on Project-Based Learning', 'guideline', 'Lower Secondary', NULL, 2024, '978-9970-494-69-9', 'verified', 'Sets the Project Work standards (N4).'),
  ('ncdc-lsc-assessment-framework', 'Lower Secondary Assessment Framework', 'assessment_framework', 'Lower Secondary', NULL, NULL, '', 'awaiting', ''),
  ('uneb-uce-guidelines', 'Uganda Certificate of Education Assessment Guidelines', 'assessment_guidelines', 'Lower Secondary', NULL, NULL, '', 'awaiting', ''),
  -- Lower Secondary textbooks and teacher's guides (2020 prototypes) and the S4 learner's book
  ('ncdc-lsc-s1-agriculture-prototype-2020', 'Senior One Textbook Prototype: Agriculture', 'prototype', 'Lower Secondary', 'AGR', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-biology-prototype-2020', 'Senior One Textbook Prototype: Biology', 'prototype', 'Lower Secondary', 'BIO', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-cre-prototype-2020', 'Senior One Textbook Prototype: Christian Religious Education', 'prototype', 'Lower Secondary', 'RE', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-general-science-prototype-2020', 'Senior One Textbook Prototype: General Science', 'prototype', 'Lower Secondary', 'GSC', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-geography-prototype-2020', 'Senior One Textbook Prototype: Geography', 'prototype', 'Lower Secondary', 'GEO', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-nft-prototype-2020', 'Senior One Textbook Prototype: Nutrition and Food Technology', 'prototype', 'Lower Secondary', 'NFT', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-td-prototype-2020', 'Senior One Textbook Prototype: Technology and Design', 'prototype', 'Lower Secondary', 'TD', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-biology-tg-2020', 'Senior One Teacher''s Guide Prototype: Biology', 'teachers_guide', 'Lower Secondary', 'BIO', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-geography-tg-2020', 'Senior One Teacher''s Guide Prototype: Geography', 'teachers_guide', 'Lower Secondary', 'GEO', 2020, '', 'verified', ''),
  ('ncdc-lsc-s1-physics-tg-2020', 'Senior One Teacher''s Guide Prototype: Physics', 'teachers_guide', 'Lower Secondary', 'PHY', 2020, '', 'verified', ''),
  ('ncdc-lsc-s4-hpe-learners-book-2021', 'History and Political Education: Senior Four Learner''s Book', 'learners_book', 'Lower Secondary', 'HPE', 2021, '978-9970-898-18-3', 'verified', ''),
  ('ncdc-textbook-specification', 'Textbook Specification', 'guideline', 'Lower Secondary', NULL, NULL, '', 'verified', 'How Maple''s own learner books and teacher guides are built (N6).'),
  -- Lower Secondary school life and teacher support
  ('ncdc-lsc-school-time-2024', 'Guidelines on the Utilisation of School Time after 2:55 pm', 'guideline', 'Lower Secondary', NULL, 2024, '978-9970-494-70-5', 'verified', 'Co-curricular time (N8).'),
  ('ncdc-aep-guidance-counselling-2019', 'Accelerated Education Programme: Integration of Guidance and Counselling', 'guideline', 'Lower Secondary', NULL, 2019, '', 'verified', 'Guidance and counselling for staff (N8).'),
  ('ncdc-teacher-support-assessment', 'Digital Content for Teacher Support, Module 4: Assessment in CBC', 'guideline', 'Lower Secondary', NULL, NULL, '', 'verified', ''),
  -- Advanced Secondary: the 2025 syllabuses held
  ('ncdc-asc-agriculture-2025', 'Advanced Secondary Curriculum: Agriculture Syllabus', 'syllabus', 'Advanced Secondary', 'AGR', 2025, '978-9970-675-45-6', 'verified', ''),
  ('ncdc-asc-biology-2025', 'Advanced Secondary Curriculum: Biology Syllabus', 'syllabus', 'Advanced Secondary', 'BIO', 2025, '978-9970-675-23-4', 'verified', ''),
  ('ncdc-asc-chemistry-2025', 'Advanced Secondary Curriculum: Chemistry Syllabus', 'syllabus', 'Advanced Secondary', 'CHE', 2025, '978-9970-675-43-2', 'verified', ''),
  ('ncdc-asc-clothing-textile-2025', 'Advanced Secondary Curriculum: Clothing and Textiles Syllabus', 'syllabus', 'Advanced Secondary', 'CT', 2025, '978-9970-675-47-0', 'verified', ''),
  ('ncdc-asc-cre-2025', 'Advanced Secondary Curriculum: Christian Religious Education Syllabus', 'syllabus', 'Advanced Secondary', 'CRE', 2025, '978-9970-675-33-3', 'verified', ''),
  ('ncdc-asc-economics-2025', 'Advanced Secondary Curriculum: Economics Syllabus', 'syllabus', 'Advanced Secondary', 'ECO', 2025, '978-9970-675-40-1', 'verified', ''),
  ('ncdc-asc-entrepreneurship-2025', 'Advanced Secondary Curriculum: Entrepreneurship Education Syllabus', 'syllabus', 'Advanced Secondary', 'ENTED', 2025, '978-9970-675-29-6', 'verified', ''),
  ('ncdc-asc-food-nutrition-2025', 'Advanced Secondary Curriculum: Food and Nutrition Syllabus', 'syllabus', 'Advanced Secondary', 'FN', 2025, '978-9970-675-32-6', 'verified', ''),
  ('ncdc-asc-geography-2025', 'Advanced Secondary Curriculum: Geography Syllabus', 'syllabus', 'Advanced Secondary', 'GEO', 2025, '978-9970-675-52-8', 'verified', ''),
  ('ncdc-asc-general-paper-2025', 'Advanced Secondary Curriculum: General Paper Syllabus', 'syllabus', 'Advanced Secondary', 'GP', 2025, '978-9970-494-99-6', 'verified', ''),
  -- Advanced Secondary: the 2025 syllabuses still needed
  ('ncdc-asc-arabic-syllabus', 'Advanced Secondary Curriculum: Arabic Syllabus', 'syllabus', 'Advanced Secondary', 'ARA', NULL, '', 'awaiting', ''),
  ('ncdc-asc-art-design-syllabus', 'Advanced Secondary Curriculum: Art and Design Syllabus', 'syllabus', 'Advanced Secondary', 'ART', NULL, '', 'awaiting', ''),
  ('ncdc-asc-chinese-syllabus', 'Advanced Secondary Curriculum: Chinese Syllabus', 'syllabus', 'Advanced Secondary', 'CHI', NULL, '', 'awaiting', ''),
  ('ncdc-asc-french-syllabus', 'Advanced Secondary Curriculum: French Syllabus', 'syllabus', 'Advanced Secondary', 'FRE', NULL, '', 'awaiting', ''),
  ('ncdc-asc-german-syllabus', 'Advanced Secondary Curriculum: German Syllabus', 'syllabus', 'Advanced Secondary', 'GER', NULL, '', 'awaiting', ''),
  ('ncdc-asc-history-syllabus', 'Advanced Secondary Curriculum: History Syllabus', 'syllabus', 'Advanced Secondary', 'HIS', NULL, '', 'awaiting', ''),
  ('ncdc-asc-ire-syllabus', 'Advanced Secondary Curriculum: Islamic Religious Education Syllabus', 'syllabus', 'Advanced Secondary', 'IRE', NULL, '', 'awaiting', ''),
  ('ncdc-asc-kiswahili-syllabus', 'Advanced Secondary Curriculum: Kiswahili Syllabus', 'syllabus', 'Advanced Secondary', 'KIS', NULL, '', 'awaiting', ''),
  ('ncdc-asc-latin-syllabus', 'Advanced Secondary Curriculum: Latin Syllabus', 'syllabus', 'Advanced Secondary', 'LAT', NULL, '', 'awaiting', ''),
  ('ncdc-asc-literature-syllabus', 'Advanced Secondary Curriculum: Literature in English Syllabus', 'syllabus', 'Advanced Secondary', 'LIT', NULL, '', 'awaiting', ''),
  ('ncdc-asc-local-languages-syllabus', 'Advanced Secondary Curriculum: Local Languages Syllabus', 'syllabus', 'Advanced Secondary', 'LL', NULL, '', 'awaiting', ''),
  ('ncdc-asc-metal-work-syllabus', 'Advanced Secondary Curriculum: Metal Work Syllabus', 'syllabus', 'Advanced Secondary', 'MW', NULL, '', 'awaiting', ''),
  ('ncdc-asc-music-syllabus', 'Advanced Secondary Curriculum: Music Syllabus', 'syllabus', 'Advanced Secondary', 'MUS', NULL, '', 'awaiting', ''),
  ('ncdc-asc-physics-syllabus', 'Advanced Secondary Curriculum: Physics Syllabus', 'syllabus', 'Advanced Secondary', 'PHY', NULL, '', 'awaiting', ''),
  ('ncdc-asc-principal-mathematics-syllabus', 'Advanced Secondary Curriculum: Principal Mathematics Syllabus', 'syllabus', 'Advanced Secondary', 'PMATH', NULL, '', 'awaiting', ''),
  ('ncdc-asc-subsidiary-ict-syllabus', 'Advanced Secondary Curriculum: Subsidiary ICT Syllabus', 'syllabus', 'Advanced Secondary', 'SICT', NULL, '', 'awaiting', ''),
  ('ncdc-asc-subsidiary-mathematics-syllabus', 'Advanced Secondary Curriculum: Subsidiary Mathematics Syllabus', 'syllabus', 'Advanced Secondary', 'SMATH', NULL, '', 'awaiting', 'The 2020 revised edition of the earlier syllabus is held.'),
  ('ncdc-asc-technical-drawing-syllabus', 'Advanced Secondary Curriculum: Technical Drawing Syllabus', 'syllabus', 'Advanced Secondary', 'TDR', NULL, '', 'awaiting', ''),
  ('ncdc-asc-wood-work-syllabus', 'Advanced Secondary Curriculum: Wood Work Syllabus', 'syllabus', 'Advanced Secondary', 'WW', NULL, '', 'awaiting', ''),
  -- Advanced Secondary assessment: the 2026 framework and the subject guidelines held
  ('ncdc-asc-assessment-framework-2026', 'Assessment Framework for the Advanced Secondary Curriculum', 'assessment_framework', 'Advanced Secondary', NULL, 2026, '978-9970-494-50-7', 'verified', ''),
  ('ncdc-asc-agriculture-guidelines-2026', 'Agriculture Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'AGR', 2026, '978-9913-06-112-4', 'verified', ''),
  ('ncdc-asc-biology-guidelines-2026', 'Biology Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'BIO', 2026, '978-9913-06-110-0', 'verified', ''),
  ('ncdc-asc-chemistry-guidelines-2026', 'Chemistry Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'CHE', 2026, '978-9970-494-57-6', 'verified', 'Prints the same ISBN as an Accelerated Education Programme syllabus (NR7).'),
  ('ncdc-asc-clothing-textile-guidelines-2026', 'Clothing and Textile Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'CT', 2026, '978-9900-494-53-8', 'verified', 'Its ISBN, as printed, differs from an Accelerated Education Programme syllabus''s only in its prefix (NR7).'),
  ('ncdc-asc-cre-guidelines-2026', 'Christian Religious Education Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'CRE', 2026, '978-9970-494-58-3', 'verified', 'Prints the same ISBN as an Accelerated Education Programme syllabus (NR7).'),
  ('ncdc-asc-economics-guidelines-2026', 'Economics Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'ECO', 2026, '978-9970-494-63-7', 'verified', ''),
  ('ncdc-asc-food-nutrition-guidelines-2026', 'Food and Nutrition Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'FN', 2026, '978-9970-494-54-5', 'verified', 'Prints the same ISBN as an Accelerated Education Programme syllabus (NR7).'),
  ('ncdc-asc-ict-guidelines-2026', 'ICT Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'SICT', 2026, '978-9913-06-118-6', 'verified', ''),
  ('ncdc-asc-literature-guidelines-2026', 'Literature Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'LIT', 2026, '978-9970-494-60-6', 'verified', 'Prints the same ISBN as an Accelerated Education Programme syllabus (NR7).'),
  ('ncdc-asc-principal-mathematics-guidelines-2026', 'Principal Mathematics Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'PMATH', 2026, '978-9913-06-116-2', 'verified', ''),
  -- Advanced Secondary: the subject guidelines still needed
  ('ncdc-asc-arabic-guidelines', 'Arabic Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'ARA', NULL, '', 'awaiting', ''),
  ('ncdc-asc-art-design-guidelines', 'Art and Design Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'ART', NULL, '', 'awaiting', ''),
  ('ncdc-asc-chinese-guidelines', 'Chinese Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'CHI', NULL, '', 'awaiting', ''),
  ('ncdc-asc-entrepreneurship-guidelines', 'Entrepreneurship Education Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'ENTED', NULL, '', 'awaiting', ''),
  ('ncdc-asc-french-guidelines', 'French Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'FRE', NULL, '', 'awaiting', ''),
  ('ncdc-asc-general-paper-guidelines', 'General Paper Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'GP', NULL, '', 'awaiting', ''),
  ('ncdc-asc-geography-guidelines', 'Geography Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'GEO', NULL, '', 'awaiting', ''),
  ('ncdc-asc-german-guidelines', 'German Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'GER', NULL, '', 'awaiting', ''),
  ('ncdc-asc-history-guidelines', 'History Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'HIS', NULL, '', 'awaiting', ''),
  ('ncdc-asc-ire-guidelines', 'Islamic Religious Education Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'IRE', NULL, '', 'awaiting', ''),
  ('ncdc-asc-kiswahili-guidelines', 'Kiswahili Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'KIS', NULL, '', 'awaiting', ''),
  ('ncdc-asc-latin-guidelines', 'Latin Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'LAT', NULL, '', 'awaiting', ''),
  ('ncdc-asc-local-languages-guidelines', 'Local Languages Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'LL', NULL, '', 'awaiting', ''),
  ('ncdc-asc-metal-work-guidelines', 'Metal Work Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'MW', NULL, '', 'awaiting', ''),
  ('ncdc-asc-music-guidelines', 'Music Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'MUS', NULL, '', 'awaiting', ''),
  ('ncdc-asc-physics-guidelines', 'Physics Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'PHY', NULL, '', 'awaiting', ''),
  ('ncdc-asc-subsidiary-mathematics-guidelines', 'Subsidiary Mathematics Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'SMATH', NULL, '', 'awaiting', ''),
  ('ncdc-asc-technical-drawing-guidelines', 'Technical Drawing Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'TDR', NULL, '', 'awaiting', ''),
  ('ncdc-asc-wood-work-guidelines', 'Wood Work Assessment Guidelines', 'assessment_guidelines', 'Advanced Secondary', 'WW', NULL, '', 'awaiting', ''),
  -- Advanced Secondary: the earlier A-level documents, superseded by the 2025 curriculum (NR5)
  ('ncdc-uace-syllabi-2013-v1', 'Teaching Syllabi for the Uganda Advanced Certificate of Education, Volume 1: Biology, Chemistry, Agriculture', 'syllabus', 'Advanced Secondary', NULL, 2013, '978-9970-00-046-3', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  ('ncdc-uace-syllabi-2013-v2', 'Teaching Syllabi for the Uganda Advanced Certificate of Education, Volume 2: Physics, Mathematics', 'syllabus', 'Advanced Secondary', NULL, 2013, '978-9970-00-047-0', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  ('ncdc-uace-syllabi-2013-v3', 'Teaching Syllabi for the Uganda Advanced Certificate of Education, Volume 3: Engineering Metalwork, Technical Drawing, Woodwork', 'syllabus', 'Advanced Secondary', NULL, 2013, '978-9970-00-048-7', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  ('ncdc-uace-syllabi-2013-v4', 'Teaching Syllabi for the Uganda Advanced Certificate of Education, Volume 4: Economics, Geography, History', 'syllabus', 'Advanced Secondary', NULL, 2013, '978-9970-00-049-4', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5). A 2016 printing is also held.'),
  ('ncdc-uace-syllabi-2013-v7', 'Teaching Syllabi for the Uganda Advanced Certificate of Education, Volume 7: Clothing and Textiles, Foods and Nutrition', 'syllabus', 'Advanced Secondary', NULL, 2013, '978-9970-00-052-4', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  ('ncdc-al-general-paper-2020', 'Advanced Level Syllabus: General Paper, Revised Edition', 'syllabus', 'Advanced Secondary', 'GP', 2020, '978-9970-898-16-9', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  ('ncdc-al-subsidiary-mathematics-2020', 'Advanced Level Syllabus: Subsidiary Mathematics, Revised Edition', 'syllabus', 'Advanced Secondary', 'SMATH', 2020, '978-9970-898-15-2', 'reference', 'Earlier syllabus, superseded by the 2025 curriculum, whose syllabus is awaited: reference only (NR5).'),
  ('ncdc-uace-entrepreneurship-2012', 'Entrepreneurship Education Teaching Syllabus for the Uganda Advanced Certificate of Education', 'syllabus', 'Advanced Secondary', 'ENTED', 2012, '978-9970-00-000-5', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  ('ncdc-uace-entrepreneurship-tg-2012', 'Entrepreneurship Education Teacher''s Guide for Advanced Level, Senior Five and Six', 'teachers_guide', 'Advanced Secondary', 'ENTED', 2012, '978-9970-00-002-9', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  ('ncdc-uace-entrepreneurship-s6-2012', 'Entrepreneurship Education Learner''s Book for Advanced Level, Senior 6', 'learners_book', 'Advanced Secondary', 'ENTED', 2012, '978-9970-00-004-3', 'reference', 'Superseded by the 2025 curriculum: reference only (NR5).'),
  -- Primary: the books Maple's adaptation is made from, P4 Mathematics now among them, and what is awaited
  ('ncdc-p4-english-2010', 'Primary Four English Syllabus', 'syllabus', 'Primary', 'ENG', 2010, '978-9970-117-43-7', 'verified', ''),
  ('ncdc-p4-science-2009', 'Primary Four Integrated Science Syllabus', 'syllabus', 'Primary', 'ISC', 2009, '978-9970-117-46-8', 'verified', ''),
  ('ncdc-p4-sst-2010', 'Primary Four Social Studies Syllabus', 'syllabus', 'Primary', 'SST', 2010, '978-9970-117-49-9', 'verified', ''),
  ('ncdc-p4-maths-2010', 'Primary Four Mathematics Syllabus', 'syllabus', 'Primary', 'MATH', 2010, '978-9970-117-40-6', 'verified', 'Maple''s adaptation of it is phase P6 of the primary plan (N7).'),
  ('ncdc-p5-set-one-2010', 'Primary 5 Curriculum, Set One', 'syllabus', 'Primary', NULL, 2010, '978-9970-117-91-8', 'verified', ''),
  ('ncdc-p5-set-two-2009', 'Primary 5 Curriculum, Set Two: Creative Arts and Physical Education', 'syllabus', 'Primary', 'CAPE', 2009, '', 'verified', ''),
  ('ncdc-p6-set-one-2010', 'Primary Six Curriculum, Set One', 'syllabus', 'Primary', NULL, 2010, '978-9970-117-93-2', 'verified', ''),
  ('ncdc-p6-set-two-2010', 'Primary Six Curriculum, Set Two', 'syllabus', 'Primary', NULL, 2010, '978-9970-117-94-9', 'verified', ''),
  ('ncdc-p7-set-one-2012', 'Primary Seven Curriculum, Set One', 'syllabus', 'Primary', NULL, 2012, '978-9970-117-95-6', 'verified', ''),
  ('ncdc-p7-set-two-2012', 'Primary Seven Curriculum, Set Two', 'syllabus', 'Primary', NULL, 2012, '978-9970-117-96-3', 'verified', ''),
  ('ncdc-p4-kiswahili-manual-2022', 'Primary Four Kiswahili Syllabus Training Manual', 'guideline', 'Primary', 'KIS', 2022, '978-9970-675-56-2', 'reference', 'Guidance until Maple offers Kiswahili at primary (N7).'),
  ('ncdc-aep-social-studies', 'Accelerated Education Programme: Social Studies Syllabus, Levels 2 and 3', 'syllabus', 'Primary', 'SST', NULL, '978-9970-00-104-0', 'reference', 'For out-of-school learners of primary age: reference only.'),
  ('ncdc-p4-re-syllabus', 'Primary Four Religious Education Syllabus', 'syllabus', 'Primary', 'RE', NULL, '', 'awaiting', ''),
  ('ncdc-p4-local-language-syllabus', 'Primary Four Local Language Syllabus', 'syllabus', 'Primary', 'LL', NULL, '', 'awaiting', ''),
  ('ncdc-p4-cape-syllabus', 'Primary Four Creative Arts and Physical Education Syllabus', 'syllabus', 'Primary', 'CAPE', NULL, '', 'awaiting', ''),
  -- Nursery is not offered (NR6); its framework is kept for reference
  ('ncdc-ecd-framework-2005', 'Learning Framework for Early Childhood Development', 'framework', 'Nursery', NULL, 2005, '', 'reference', 'Nursery is not offered (NR6).'),
  -- NCDC practice, for every level
  ('ncdc-translation-guidelines-2024', 'NCDC Translation Guidelines', 'guideline', NULL, NULL, 2024, '978-9970-675-18-0', 'verified', 'Local Language and translation work.'),
  ('ncdc-terminology-handbook-2024', 'Terminology Development Handbook: Facilitator''s Guide', 'guideline', NULL, NULL, 2024, '978-9970-494-81-1', 'verified', 'Local Language and translation work.'),
  ('ncdc-materials-quality-assurance', 'Materials Quality Assurance: Illustration and Layout Process', 'guideline', NULL, NULL, NULL, '', 'verified', 'Maple''s book quality review (N6).');

UPDATE seed_sources SET authority = 'UNEB' WHERE code = 'uneb-uce-guidelines';

-- New documents are added; documents already held (00051, 00072) keep their title, status and review date and gain
-- their kind, level, subject and note.
INSERT INTO curriculum_source_documents (track_id, code, title, authority, year, isbn, status, reviewed_on, kind,
    education_level_id, subject_id, note)
SELECT t.id, s.code, s.title, s.authority, s.year, s.isbn, s.status,
       CASE WHEN s.status = 'awaiting' THEN NULL ELSE DATE '2026-12-07' END, s.kind, el.id, subj.id, s.note
FROM seed_sources s
JOIN curriculum_curriculumtrack t ON t.name = 'NCDC'
JOIN curriculum_country c ON c.id = t.country_id AND c.code = 'UG'
LEFT JOIN curriculum_educationlevel el ON el.track_id = t.id AND el.name = s.level
LEFT JOIN curriculum_subject subj ON subj.code = s.subject
ON CONFLICT (track_id, code) DO UPDATE SET kind = EXCLUDED.kind, education_level_id = EXCLUDED.education_level_id,
    subject_id = EXCLUDED.subject_id, note = EXCLUDED.note;

-- The Advanced Secondary Curriculum 2025, a draft until its syllabuses are imported (N5): no school is set up on it
-- and nothing is covered against it.
INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id, education_level_id, display_name,
    short_name, curriculum_authority, exam_authority, qualification, status, source_document_id, effective_date, basis)
SELECT 'Curriculum 2025', false, NULL, t.id, el.id, 'Uganda Advanced Secondary — Competency-Based Curriculum (2025)',
       'Uganda Advanced Secondary CBC', 'NCDC', 'UNEB', 'Uganda Advanced Certificate of Education (UACE)', 'draft', d.id,
       NULL, 'official'
FROM curriculum_curriculumtrack t
JOIN curriculum_country c ON c.id = t.country_id AND c.code = 'UG'
JOIN curriculum_educationlevel el ON el.track_id = t.id AND el.name = 'Advanced Secondary'
JOIN curriculum_source_documents d ON d.track_id = t.id AND d.code = 'ncdc-asc-assessment-framework-2026'
WHERE t.name = 'NCDC'
ON CONFLICT (education_level_id, version_label) WHERE education_level_id IS NOT NULL DO NOTHING;

-- Table 1 (pp. 4–11): each subject's assessment constructs and end-of-cycle papers.
CREATE TEMP TABLE seed_table1 (subject text, constructs smallint, papers smallint) ON COMMIT DROP;
INSERT INTO seed_table1 VALUES
  ('AGR', 3, 2), ('ARA', 1, 2), ('ART', 2, 2), ('BIO', 4, 2), ('CHE', 4, 2), ('CHI', 1, 2), ('CRE', 5, 2),
  ('CT', 3, 2), ('ECO', 4, 2), ('ENTED', 3, 2), ('FN', 4, 2), ('FRE', 1, 2), ('GP', 2, 1), ('GEO', 4, 2),
  ('GER', 1, 2), ('HIS', 4, 2), ('IRE', 5, 2), ('KIS', 2, 2), ('LAT', 1, 2), ('LIT', 2, 2), ('LL', 3, 2),
  ('MW', 2, 2), ('MUS', 4, 3), ('PHY', 4, 2), ('PMATH', 5, 2), ('SICT', 4, 2), ('SMATH', 4, 1), ('TDR', 4, 3),
  ('WW', 1, 2);

INSERT INTO curriculum_subject_assessments (version_id, subject_id, constructs, papers, source_document_id, pages)
SELECT v.id, subj.id, s.constructs, s.papers, v.source_document_id, '4–11'
FROM seed_table1 s
JOIN curriculum_subject subj ON subj.code = s.subject
JOIN curriculum_curriculumversion v ON v.version_label = 'Curriculum 2025'
JOIN curriculum_educationlevel el ON el.id = v.education_level_id AND el.name = 'Advanced Secondary'
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.name = 'NCDC'
JOIN curriculum_country c ON c.id = t.country_id AND c.code = 'UG'
ON CONFLICT (version_id, subject_id) DO NOTHING;

-- +goose Down
-- The Django-era foreign keys are deferred; check them now so the ALTER below has no pending trigger events.
SET CONSTRAINTS ALL IMMEDIATE;
DROP TABLE curriculum_subject_assessments;
DELETE FROM curriculum_curriculumversion v
USING curriculum_educationlevel el
WHERE el.id = v.education_level_id AND el.name = 'Advanced Secondary' AND v.version_label = 'Curriculum 2025';
-- The documents this migration added; those from 00051 and 00072 stay.
DELETE FROM curriculum_source_documents
WHERE code NOT IN ('ncdc-lsc-framework-2019', 'ncdc-p4-english-2010', 'ncdc-p4-science-2009', 'ncdc-p4-sst-2010',
    'ncdc-p5-set-one-2010', 'ncdc-p5-set-two-2009', 'ncdc-p6-set-one-2010', 'ncdc-p6-set-two-2010',
    'ncdc-p7-set-one-2012', 'ncdc-p7-set-two-2012');
DROP INDEX curriculum_source_documents_level;
ALTER TABLE curriculum_source_documents
    DROP CONSTRAINT curriculum_source_documents_status_check,
    ADD CONSTRAINT curriculum_source_documents_status_check CHECK (status IN ('verified', 'awaiting')),
    DROP COLUMN note, DROP COLUMN subject_id, DROP COLUMN education_level_id, DROP COLUMN kind;
