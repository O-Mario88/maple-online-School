-- +goose Up
-- The coverage matrix's exemptions (docs/curriculum-cbc.md phase 7a; specification §56). A platform admin marks a kind
-- of resource not applicable to one topic, or to every topic of a class's subject, with the reason, so the matrix
-- never reports it missing. Everything else in the matrix is computed from the reviews phases 3 and 6c keep.
CREATE TABLE coverage_exemptions (
    id             bigserial   PRIMARY KEY,
    class_level_id bigint      NOT NULL REFERENCES curriculum_classlevel (id) ON DELETE CASCADE,
    subject_id     bigint      NOT NULL REFERENCES curriculum_subject (id) ON DELETE CASCADE,
    -- NULL: every topic of the class's subject.
    topic_id       bigint      REFERENCES curriculum_topic (id) ON DELETE CASCADE,
    kind           text        NOT NULL CHECK (kind IN ('books', 'notes', 'videos', 'exercises', 'assignments',
                                                        'paper_questions', 'integration', 'projects', 'practicals',
                                                        'assessments')),
    reason         text        NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 500),
    created_by     bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX coverage_exemptions_once ON coverage_exemptions (class_level_id, subject_id, COALESCE(topic_id, 0), kind);

-- +goose Down
DROP TABLE coverage_exemptions;
