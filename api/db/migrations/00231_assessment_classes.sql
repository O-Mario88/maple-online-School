-- +goose Up
-- Which classes a piece of work is set for. A teacher sets work for their class spaces (space_id);
-- a school class can also be named directly (class_id). Work reaches a learner only through one of
-- these: they are enrolled in the class (or the space's class) or have joined the space.
CREATE TABLE assessment_classes (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assessment_id bigint NOT NULL REFERENCES assessments_assessment(id) ON DELETE CASCADE,
    space_id      bigint REFERENCES teacher_class_spaces(id) ON DELETE CASCADE,
    class_id      bigint REFERENCES classes_class(id) ON DELETE CASCADE,
    CONSTRAINT assessment_classes_one_target CHECK (num_nonnulls(space_id, class_id) = 1)
);

CREATE UNIQUE INDEX assessment_classes_space_uniq ON assessment_classes (assessment_id, space_id) WHERE space_id IS NOT NULL;
CREATE UNIQUE INDEX assessment_classes_class_uniq ON assessment_classes (assessment_id, class_id) WHERE class_id IS NOT NULL;
CREATE INDEX assessment_classes_class_idx ON assessment_classes (class_id);
CREATE INDEX assessment_classes_space_idx ON assessment_classes (space_id);

-- Work set before this table: the class spaces its builder named (the teacher's own), and failing
-- that every class its author teaches, so learners keep the work their own teachers set them.
INSERT INTO assessment_classes (assessment_id, space_id)
SELECT DISTINCT a.id, sp.id
FROM assessments_assessment a
CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(a.builder_config -> 'class_ids') = 'array' THEN a.builder_config -> 'class_ids' ELSE '[]'::jsonb END) AS x(id)
JOIN teacher_class_spaces sp
  ON sp.id = CASE WHEN x.id ~ '^[0-9]{1,18}$' THEN x.id::bigint END AND sp.teacher_id = a.created_by_id;

INSERT INTO assessment_classes (assessment_id, class_id)
SELECT a.id, c.id
FROM assessments_assessment a
JOIN classes_class c ON c.teacher_id = a.created_by_id
WHERE NOT EXISTS (SELECT 1 FROM assessment_classes t WHERE t.assessment_id = a.id);

-- +goose Down
DROP TABLE assessment_classes;
