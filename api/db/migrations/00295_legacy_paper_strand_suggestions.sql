-- +goose Up
-- The legacy KCSE practice archive (docs/kenya-assessment-chain.md, A7; Edwin's specification of 16 Dec 2026): a KCSE
-- past paper may be suggested as optional revision for a KICD strand. Only papers of a legacy 8-4-4 examination may
-- be suggested, and the suggestion never makes KCSE a learner's exam or counts towards CBE grading.
CREATE TABLE legacy_paper_strand_suggestions (
    past_paper_id bigint NOT NULL REFERENCES past_papers(id) ON DELETE CASCADE,
    topic_id      bigint NOT NULL REFERENCES curriculum_topic(id) ON DELETE CASCADE,
    PRIMARY KEY (past_paper_id, topic_id)
);
CREATE INDEX legacy_paper_strand_suggestions_topic_idx ON legacy_paper_strand_suggestions (topic_id);

-- +goose StatementBegin
CREATE FUNCTION legacy_paper_is_legacy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM past_papers p JOIN national_exams e ON e.code = upper(p.board)
                   WHERE p.id = NEW.past_paper_id AND e.system_code = 'LEGACY_844') THEN
        RAISE EXCEPTION 'past paper % is not a legacy 8-4-4 paper', NEW.past_paper_id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER legacy_paper_strand_suggestions_legacy BEFORE INSERT OR UPDATE ON legacy_paper_strand_suggestions
    FOR EACH ROW EXECUTE FUNCTION legacy_paper_is_legacy();

-- +goose Down
DROP TABLE legacy_paper_strand_suggestions;
DROP FUNCTION legacy_paper_is_legacy();
