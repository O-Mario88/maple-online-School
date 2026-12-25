-- The level a teacher gives a learner on a rubric line that assesses a learning outcome, kept with the mark, its
-- drafts and the marks it replaced. A released level is competency evidence like that of an Activity of Integration;
-- source_id is then the submission.

-- +goose Up
ALTER TABLE grading_graderecord ADD COLUMN rubric_levels jsonb NOT NULL DEFAULT '{}';
ALTER TABLE mark_history ADD COLUMN rubric_levels jsonb NOT NULL DEFAULT '{}';
ALTER TABLE mark_drafts ADD COLUMN rubric_levels jsonb NOT NULL DEFAULT '{}';
ALTER TABLE competency_evidence DROP CONSTRAINT competency_evidence_source_kind_check;
ALTER TABLE competency_evidence ADD CONSTRAINT competency_evidence_source_kind_check
    CHECK (source_kind IN ('activity_of_integration', 'project', 'practical', 'assignment'));

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION keep_replaced_mark() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (OLD.score, COALESCE(OLD.teacher_feedback, ''), OLD.rubric_scores, OLD.quick_comments, OLD.rubric_levels)
       IS DISTINCT FROM (NEW.score, COALESCE(NEW.teacher_feedback, ''), NEW.rubric_scores, NEW.quick_comments, NEW.rubric_levels) THEN
        INSERT INTO mark_history (submission_id, version, score, teacher_feedback, rubric_scores, quick_comments, rubric_levels, marked_by_id,
                                  change_reason, marked_at)
        VALUES (OLD.submission_id, OLD.version, OLD.score, COALESCE(OLD.teacher_feedback, ''), OLD.rubric_scores, OLD.quick_comments, OLD.rubric_levels,
                OLD.marked_by_id, OLD.change_reason, OLD.graded_at);
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION keep_replaced_mark() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (OLD.score, COALESCE(OLD.teacher_feedback, ''), OLD.rubric_scores, OLD.quick_comments)
       IS DISTINCT FROM (NEW.score, COALESCE(NEW.teacher_feedback, ''), NEW.rubric_scores, NEW.quick_comments) THEN
        INSERT INTO mark_history (submission_id, version, score, teacher_feedback, rubric_scores, quick_comments, marked_by_id, change_reason, marked_at)
        VALUES (OLD.submission_id, OLD.version, OLD.score, COALESCE(OLD.teacher_feedback, ''), OLD.rubric_scores, OLD.quick_comments,
                OLD.marked_by_id, OLD.change_reason, OLD.graded_at);
        NEW.version := OLD.version + 1;
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
-- The earlier rule has no place for a level from an assignment, so those records go with it.
DELETE FROM competency_evidence WHERE source_kind = 'assignment';
ALTER TABLE competency_evidence DROP CONSTRAINT competency_evidence_source_kind_check;
ALTER TABLE competency_evidence ADD CONSTRAINT competency_evidence_source_kind_check
    CHECK (source_kind IN ('activity_of_integration', 'project', 'practical'));
ALTER TABLE mark_drafts DROP COLUMN rubric_levels;
ALTER TABLE mark_history DROP COLUMN rubric_levels;
ALTER TABLE grading_graderecord DROP COLUMN rubric_levels;
