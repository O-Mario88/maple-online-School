-- +goose Up
-- Persist rubric criterion scores and selected quick-comment chips alongside each grade record
-- for the Teacher Speed-Grader (/teach/grading).

ALTER TABLE grading_graderecord
    ADD COLUMN rubric_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN quick_comments jsonb NOT NULL DEFAULT '[]'::jsonb;

-- +goose Down
ALTER TABLE grading_graderecord
    DROP COLUMN quick_comments,
    DROP COLUMN rubric_scores;
