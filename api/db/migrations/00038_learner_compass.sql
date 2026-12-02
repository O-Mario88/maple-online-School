-- +goose Up
-- A learner's own Career Compass (internal/compass): their interest answers, the careers and
-- scholarships they saved, the career events they signed up for and the steps they agreed to.
-- Private to the learner; the API checks every id against the directory Maple writes
-- (site_content 'career-compass') before saving.
CREATE TABLE learner_compass (
    account_id bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    state      jsonb       NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE learner_compass;
