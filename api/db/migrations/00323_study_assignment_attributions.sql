-- +goose Up
-- Each teacher who sets a library item for a learner keeps their own attribution. A learner's library
-- holds one assignment per item (resources_contentassignment is unique by item, learner and assigner
-- type), so a second teacher setting the same item used to overwrite the first one's name and note.
-- The assignment now keeps the teacher who set it first, and every teacher's note and class live here.
CREATE TABLE study_assignment_attributions (
    assignment_id uuid NOT NULL REFERENCES resources_contentassignment (id) ON DELETE CASCADE,
    teacher_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    class_id bigint REFERENCES classes_class (id) ON DELETE SET NULL,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (assignment_id, teacher_id)
);
CREATE INDEX study_assignment_attributions_teacher_idx ON study_assignment_attributions (teacher_id);

-- The teachers already on record keep their attribution.
INSERT INTO study_assignment_attributions (assignment_id, teacher_id, class_id, note, created_at, updated_at)
SELECT id, assigned_by_id, target_class_id, note, created_at, updated_at
FROM resources_contentassignment
WHERE assigned_by_type = 'teacher' AND assigned_by_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- +goose Down
DROP TABLE study_assignment_attributions;
