-- +goose Up
-- NCDC's score grid for an Activity of Integration (docs/curriculum-ncdc.md section 10, N4a). The 2022 Lower Secondary
-- sample items score an extended item's output on relevance, accuracy and coherence (0 to 3 each) and excellence (0
-- or 1). A rubric may carry the grid in the teacher's words; an assessment of work on it keeps the four scores, all or
-- none. Maple's formative levels stay the competency evidence: the score never replaces them.
ALTER TABLE assessment_rubrics
    ADD COLUMN score_grid jsonb CHECK (score_grid IS NULL OR jsonb_typeof(score_grid) = 'object');

ALTER TABLE activity_assessments
    ADD COLUMN score_relevance  smallint CHECK (score_relevance BETWEEN 0 AND 3),
    ADD COLUMN score_accuracy   smallint CHECK (score_accuracy BETWEEN 0 AND 3),
    ADD COLUMN score_coherence  smallint CHECK (score_coherence BETWEEN 0 AND 3),
    ADD COLUMN score_excellence smallint CHECK (score_excellence BETWEEN 0 AND 1),
    ADD CONSTRAINT activity_assessments_scores_whole
        CHECK (num_nulls(score_relevance, score_accuracy, score_coherence, score_excellence) IN (0, 4));

-- +goose Down
ALTER TABLE activity_assessments
    DROP CONSTRAINT activity_assessments_scores_whole,
    DROP COLUMN score_excellence,
    DROP COLUMN score_coherence,
    DROP COLUMN score_accuracy,
    DROP COLUMN score_relevance;

ALTER TABLE assessment_rubrics DROP COLUMN score_grid;
