-- +goose Up
-- The school-based assessment ledger (docs/kenya-assessment-chain.md, A3; Edwin's specification of 16 Dec 2026). A
-- Kenyan school's teachers record each SBA task towards the national assessment the class leads to
-- (national_exam_classes, migration 00291) and, once the subject's KICD strands are in Maple, the strand and
-- sub-strand it assessed. KCSE, the legacy 8-4-4 examination, is refused outright, and so is any exam that is not
-- the class's own.
CREATE TABLE learner_sba_records (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id       bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    institution_id   bigint NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    class_level_id   bigint NOT NULL REFERENCES curriculum_classlevel(id),
    subject_id       bigint NOT NULL REFERENCES curriculum_subject(id),
    exam_code        text NOT NULL REFERENCES national_exams(code) CHECK (exam_code <> 'KCSE'),
    topic_id         bigint REFERENCES curriculum_topic(id),
    subtopic_id      bigint REFERENCES curriculum_subtopic(id),
    academic_year    integer NOT NULL CHECK (academic_year BETWEEN 2020 AND 2100),
    term             smallint NOT NULL CHECK (term BETWEEN 1 AND 3),
    assessment_type  text NOT NULL CHECK (assessment_type IN ('PROJECT', 'PRACTICAL', 'WRITTEN', 'PERFORMANCE_TASK')),
    score_percent    numeric(5, 2) NOT NULL CHECK (score_percent BETWEEN 0 AND 100),
    -- KJSEA's eight bands (KJSEA Regulations 13.1) or the four-level CBC rubric.
    rubric_band_code text NOT NULL CHECK (rubric_band_code IN
        ('EE1', 'EE2', 'ME1', 'ME2', 'AE1', 'AE2', 'BE1', 'BE2', 'EE', 'ME', 'AE', 'BE')),
    evidence_url     text CHECK (evidence_url ~ '^https://[^\s]+$' AND length(evidence_url) <= 2048),
    knec_uploaded_at timestamptz,
    recorded_by      bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    CHECK (subtopic_id IS NULL OR topic_id IS NOT NULL)
);
CREATE INDEX learner_sba_records_learner_idx ON learner_sba_records (account_id, exam_code, class_level_id);
CREATE INDEX learner_sba_records_school_idx ON learner_sba_records (institution_id, class_level_id, academic_year);

-- +goose StatementBegin
CREATE FUNCTION learner_sba_record_fits_class() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM national_exam_classes WHERE class_level_id = NEW.class_level_id AND exam_code = NEW.exam_code) THEN
        RAISE EXCEPTION 'class % does not lead to %', NEW.class_level_id, NEW.exam_code USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.topic_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM curriculum_topic
            WHERE id = NEW.topic_id AND class_level_id = NEW.class_level_id AND subject_id = NEW.subject_id) THEN
        RAISE EXCEPTION 'strand % is not the class''s and subject''s', NEW.topic_id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.subtopic_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM curriculum_subtopic
            WHERE id = NEW.subtopic_id AND topic_id = NEW.topic_id) THEN
        RAISE EXCEPTION 'sub-strand % is not within strand %', NEW.subtopic_id, NEW.topic_id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER learner_sba_records_fit BEFORE INSERT OR UPDATE ON learner_sba_records
    FOR EACH ROW EXECUTE FUNCTION learner_sba_record_fits_class();

-- +goose Down
DROP TABLE learner_sba_records;
DROP FUNCTION learner_sba_record_fits_class();
