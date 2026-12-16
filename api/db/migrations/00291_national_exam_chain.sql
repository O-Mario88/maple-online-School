-- +goose Up
-- Kenya's national assessment chain (docs/kenya-assessment-chain.md, A1; Edwin's specification of 16 Dec 2026):
-- every Kenyan CBE class leads to one national assessment, KPSEA for Grades 4 to 6, KJSEA for 7 to 9 and KCBE for 10
-- to 12, and KCSE stays the legacy 8-4-4 examination, bound to no CBE class. Each exam's source says whether KNEC's
-- own documents confirm it. KEYA (Grade 3) is recorded but bound to nothing while Maple's Kenyan offering starts at
-- Grade 4.

CREATE TABLE national_exams (
    code               text PRIMARY KEY CHECK (code ~ '^[A-Z0-9]{2,16}$'),
    country_code       text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
    name               text NOT NULL,
    system_code        text NOT NULL CHECK (system_code IN ('CBE_26333', 'LEGACY_844')),
    issues_certificate boolean NOT NULL DEFAULT false,
    curriculum_linked  boolean NOT NULL,
    active_from_year   integer,
    active_until_year  integer,
    weighting          jsonb NOT NULL DEFAULT '{}'::jsonb,
    display_aliases    text[] NOT NULL DEFAULT '{}',
    source             jsonb NOT NULL,
    -- The legacy 8-4-4 system is never linked to a curriculum; CBE exams always are.
    CHECK (curriculum_linked = (system_code <> 'LEGACY_844'))
);

-- The one national assessment a class level leads to.
CREATE TABLE national_exam_classes (
    class_level_id bigint PRIMARY KEY REFERENCES curriculum_classlevel(id) ON DELETE CASCADE,
    exam_code      text NOT NULL REFERENCES national_exams(code)
);
CREATE INDEX national_exam_classes_exam_idx ON national_exam_classes (exam_code);

-- +goose StatementBegin
CREATE FUNCTION national_exam_class_is_curriculum_linked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM national_exams WHERE code = NEW.exam_code AND curriculum_linked) THEN
        RAISE EXCEPTION 'national exam % is not linked to a curriculum and cannot be bound to a class', NEW.exam_code
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER national_exam_classes_linked BEFORE INSERT OR UPDATE ON national_exam_classes
    FOR EACH ROW EXECUTE FUNCTION national_exam_class_is_curriculum_linked();

INSERT INTO national_exams (code, country_code, name, system_code, issues_certificate, curriculum_linked,
    active_from_year, active_until_year, weighting, display_aliases, source)
VALUES
    ('KEYA', 'KE', 'Grade 3 assessment', 'CBE_26333', false, true, NULL, NULL, '{"sba_g3": 1.00}', '{}',
     '{"document": "kenya-assessment-chain-spec", "verified": false, "note": "KNEC issues the Assessment Number at Grade 3 (roll-out letter 4.2); the name KEYA and the weighting are not confirmed on knec.ac.ke."}'),
    ('KPSEA', 'KE', 'Kenya Primary School Education Assessment', 'CBE_26333', false, true, NULL, NULL,
     '{"sba_g4_g6": 0.60, "kpsea_g6": 0.40}', '{}',
     '{"document": "kenya-assessment-chain-spec", "verified": false, "note": "KPSEA contributes 20% to KJSEA (KJSEA Regulations 13.5); its own 60/40 split is not confirmed on knec.ac.ke."}'),
    ('KJSEA', 'KE', 'Kenya Junior School Education Assessment', 'CBE_26333', false, true, NULL, NULL,
     '{"kpsea_g6": 0.20, "sba_g7_g8": 0.20, "kjsea_g9": 0.60}', '{}',
     '{"document": "KNEC Regulations for Kenya Junior School Education Assessment", "section": "13.1-13.5", "verified": true, "checked": "2026-12-16", "url": "https://www.knec.ac.ke/wp-content/uploads/2026/02/KJSEA-REGULATIONS.pdf"}'),
    ('KCBE', 'KE', 'Kenya Certificate of Basic Education', 'CBE_26333', true, true, 2028, NULL,
     '{"sba_g10": 0.15, "sba_g11": 0.15, "kcbe_g12": 0.70}', '{KSSEA}',
     '{"document": "KNEC Roll-out of Competency Based Assessments in Senior School (KNEC/GEN/CBA/SS/REG/2026/001)", "section": "5.0, 7.0", "verified": true, "checked": "2026-12-16", "url": "https://www.knec.ac.ke/wp-content/uploads/2026/05/ROLL-OUT-OF-COMPETECNCY-BASED-ASSESSMENTS-IN-SENIOR-SCHOOL.pdf", "note": "Piloted in 2027 with the pioneer Grade 11 cohort; a first full sitting in 2028 and the alias KSSEA come from the specification, not KNEC."}'),
    ('KCSE', 'KE', 'Kenya Certificate of Secondary Education', 'LEGACY_844', true, false, NULL, 2027,
     '{"kcse_f4": 1.00}', '{}',
     '{"document": "kenya-assessment-chain-spec", "verified": false, "note": "Legacy 8-4-4 Form 4 examination; its last sitting in 2027 is not confirmed on knec.ac.ke."}');

INSERT INTO national_exam_classes (class_level_id, exam_code)
SELECT cl.id, CASE WHEN cl.internal_canonical_grade <= 6 THEN 'KPSEA' WHEN cl.internal_canonical_grade <= 9 THEN 'KJSEA' ELSE 'KCBE' END
FROM curriculum_classlevel cl
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE'
WHERE cl.internal_canonical_grade BETWEEN 4 AND 12;

-- Papers labelled KCBE are Kenya CBE papers, like KPSEA's and KJSEA's.
INSERT INTO curriculum_board_links (board, track_id, neutral)
SELECT 'kcbe', id, false FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE'
ON CONFLICT (board) DO NOTHING;

-- +goose Down
DELETE FROM curriculum_board_links WHERE board = 'kcbe';
DROP TABLE national_exam_classes;
DROP FUNCTION national_exam_class_is_curriculum_linked();
DROP TABLE national_exams;
