-- +goose Up
-- A teacher's figures from before Maple holds their records (a teacher who taught and was reviewed
-- elsewhere first, or history older than the records): what their pages bring forward and add to what
-- Maple counts. The company's own figures are in maple_brought_forward.
CREATE TABLE teacher_brought_forward (
    teacher_id bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    measure    text   NOT NULL CHECK (measure ~ '^[a-z][a-z_:-]{0,60}$'),
    period     text   NOT NULL CHECK (period ~ '^(all|[0-9]{4}-[0-9]{2})$'),
    amount     bigint NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (teacher_id, measure, period)
);

-- +goose Down
DROP TABLE teacher_brought_forward;
