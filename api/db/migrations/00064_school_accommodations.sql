-- +goose Up
-- A school arranges an alternative (General Science, Sign Language) for a learner with special educational needs
-- (NCDC Lower Secondary framework, pp. 11, 15; docs/curriculum-cbc.md phase 6b). Only the school's headteacher,
-- deputy and director of studies read these; a learner learns only which alternatives are arranged for them.
-- A withdrawn arrangement is kept, with who withdrew it and when.
CREATE TABLE school_accommodations (
    id             bigserial PRIMARY KEY,
    institution_id bigint      NOT NULL REFERENCES institutions_institution (id) ON DELETE CASCADE,
    learner_id     bigint      NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    subject_id     bigint      NOT NULL REFERENCES curriculum_subject (id) ON DELETE CASCADE,
    note           text        NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
    arranged_by    bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    arranged_at    timestamptz NOT NULL DEFAULT now(),
    withdrawn_by   bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    withdrawn_at   timestamptz
);

-- A learner has at most one current arrangement of a subject at a school.
CREATE UNIQUE INDEX school_accommodations_current
    ON school_accommodations (institution_id, learner_id, subject_id) WHERE withdrawn_at IS NULL;

CREATE INDEX school_accommodations_learner ON school_accommodations (learner_id) WHERE withdrawn_at IS NULL;

-- +goose Down
DROP TABLE school_accommodations;
