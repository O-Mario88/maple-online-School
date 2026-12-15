-- +goose Up
-- Bases of assessment for an S5–S6 Activity of Integration (docs/curriculum-ncdc.md section 11, N5c). The Advanced
-- Secondary Assessment Framework scores an item on two or more bases, each 4 to 1 (Table 2, NR2), and reads the total
-- as a performance level (Tables 3–4, NR11). A rubric may carry its bases in the teacher's words, never with the Lower
-- Secondary grid; an activity names the construct it assesses, one of its topics' (NR12); an assessment keeps one
-- score for each basis, in the bases' order. The score is the school's record and never counts towards UNEB.
ALTER TABLE assessment_rubrics
    ADD COLUMN bases jsonb CHECK (bases IS NULL OR (jsonb_typeof(bases) = 'array' AND jsonb_array_length(bases) BETWEEN 2 AND 8)),
    ADD CONSTRAINT assessment_rubrics_one_scale CHECK (score_grid IS NULL OR bases IS NULL);

ALTER TABLE learning_activities
    ADD COLUMN construct_id bigint REFERENCES curriculum_assessment_constructs(id) ON DELETE SET NULL;

ALTER TABLE activity_assessments
    ADD COLUMN basis_scores smallint[] CHECK (basis_scores IS NULL OR (cardinality(basis_scores) BETWEEN 2 AND 8
        AND 1 <= ALL (basis_scores) AND 4 >= ALL (basis_scores)));

-- +goose Down
ALTER TABLE activity_assessments DROP COLUMN basis_scores;
ALTER TABLE learning_activities DROP COLUMN construct_id;
ALTER TABLE assessment_rubrics DROP CONSTRAINT assessment_rubrics_one_scale, DROP COLUMN bases;
