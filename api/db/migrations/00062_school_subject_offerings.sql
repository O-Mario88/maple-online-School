-- +goose Up
-- School subject offerings (docs/curriculum-cbc.md, phase 6a; specification §9). The curriculum says which
-- electives a class may take; a school says which of them it actually teaches. Compulsory subjects are always
-- offered and alternatives such as General Science are arranged per learner (phase 6b), so a school chooses only
-- among a class's electives. A class the school has not set up offers every elective the curriculum lists, so
-- nothing changes for a school until its leaders decide.

-- A class whose electives the school has set, and who set them last.
CREATE TABLE school_offering_classes (
    institution_id bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    class_level_id bigint      NOT NULL REFERENCES curriculum_classlevel(id),
    updated_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (institution_id, class_level_id)
);

-- The electives a school offers in a class it has set up; one row per subject.
CREATE TABLE school_subject_offerings (
    institution_id bigint NOT NULL,
    class_level_id bigint NOT NULL,
    subject_id     bigint NOT NULL REFERENCES curriculum_subject(id),
    PRIMARY KEY (institution_id, class_level_id, subject_id),
    FOREIGN KEY (institution_id, class_level_id) REFERENCES school_offering_classes (institution_id, class_level_id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE school_subject_offerings;
DROP TABLE school_offering_classes;
