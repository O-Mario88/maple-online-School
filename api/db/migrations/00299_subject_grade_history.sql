-- +goose Up
-- Each subject total a learner has held this term, from when it was given, so their home can say how their term
-- average moved this week ("+4% this week"): every new or changed total is kept as it is written. Totals given before
-- this migration are kept from when they were finalised, or from now when they weren't.
CREATE TABLE grading_subjectgrade_history (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subjectgrade_id bigint NOT NULL REFERENCES grading_subjectgrade(id) ON DELETE CASCADE,
    total_score     numeric(5, 2) NOT NULL,
    recorded_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX grading_subjectgrade_history_grade_idx ON grading_subjectgrade_history (subjectgrade_id, recorded_at);

-- +goose StatementBegin
CREATE FUNCTION grading_subjectgrade_keep_total() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.total_score IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.total_score IS DISTINCT FROM OLD.total_score) THEN
        INSERT INTO grading_subjectgrade_history (subjectgrade_id, total_score) VALUES (NEW.id, NEW.total_score);
    END IF;
    RETURN NULL;
END $$;
-- +goose StatementEnd

CREATE TRIGGER grading_subjectgrade_keep_total AFTER INSERT OR UPDATE OF total_score ON grading_subjectgrade
    FOR EACH ROW EXECUTE FUNCTION grading_subjectgrade_keep_total();

INSERT INTO grading_subjectgrade_history (subjectgrade_id, total_score, recorded_at)
SELECT id, total_score, COALESCE(finalized_at, now()) FROM grading_subjectgrade WHERE total_score IS NOT NULL;

-- +goose Down
DROP TRIGGER grading_subjectgrade_keep_total ON grading_subjectgrade;
DROP FUNCTION grading_subjectgrade_keep_total();
DROP TABLE grading_subjectgrade_history;
