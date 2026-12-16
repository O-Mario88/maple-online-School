-- +goose Up
-- An account's set-up from /get-started (internal/curriculum/setup.go): the curriculum and class it
-- studies, teaches or follows, and the subjects it wants to focus on. The country is the curriculum's.
CREATE TABLE account_setups (
    account_id     bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    track_id       bigint      NOT NULL REFERENCES curriculum_curriculumtrack(id),
    class_level_id bigint      NOT NULL REFERENCES curriculum_classlevel(id),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE account_setup_subjects (
    account_id bigint NOT NULL REFERENCES account_setups(account_id) ON DELETE CASCADE,
    subject_id bigint NOT NULL REFERENCES curriculum_subject(id),
    PRIMARY KEY (account_id, subject_id)
);

-- +goose Down
DROP TABLE account_setup_subjects;
DROP TABLE account_setups;
