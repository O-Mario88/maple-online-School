-- +goose Up
-- A question much of a class missed is looked at before the class is taught it again (Edwin, 2 January 2027). A row is a
-- teacher's word that the question is fine for this class: its wording, its marking guide and its figure. work is the
-- test, paper, activity or exercise by its key ("work-194"), part the question or the criterion within it.
CREATE TABLE class_question_checks (
    class_id bigint NOT NULL REFERENCES classes_class (id) ON DELETE CASCADE,
    work text NOT NULL CHECK (work ~ '^(work|activity|exercise)-[1-9][0-9]*$'),
    part text NOT NULL CHECK (length(part) BETWEEN 1 AND 60),
    checked_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    checked_at timestamptz NOT NULL DEFAULT now(),
    -- The teacher may take their word back. The row stays, so who looked and when is never lost.
    fine boolean NOT NULL DEFAULT true,
    PRIMARY KEY (class_id, work, part)
);
CREATE INDEX class_question_checks_checked_by ON class_question_checks (checked_by);

-- +goose Down
DROP TABLE class_question_checks;
