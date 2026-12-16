-- +goose Up
-- A learner's goal on their home (internal/learnerhome): the term average they aim for, which the
-- home sets against their current term average from their report marks.
CREATE TABLE learner_goals (
    account_id  bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    term_target integer     NOT NULL CHECK (term_target BETWEEN 50 AND 100),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE learner_goals;
