-- +goose Up
-- Work a teacher gives a time limit: it opens when the learner starts it, and their time runs out whether or not they
-- stay. builder_config.time_limit_minutes on older work was a switch nothing read, so it times nothing.
ALTER TABLE assessments_assessment ADD COLUMN time_limit_minutes smallint CHECK (time_limit_minutes BETWEEN 5 AND 300);

-- A learner's one sitting of timed work. closed_at is when their time was dealt with: what they had written was handed
-- in, or there was nothing to hand in.
CREATE TABLE work_sittings (
    assessment_id bigint NOT NULL REFERENCES assessments_assessment(id) ON DELETE CASCADE,
    student_id    bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    started_at    timestamptz NOT NULL DEFAULT now(),
    ends_at       timestamptz NOT NULL,
    closed_at     timestamptz,
    PRIMARY KEY (assessment_id, student_id),
    CHECK (ends_at > started_at)
);
CREATE INDEX work_sittings_student ON work_sittings (student_id);
CREATE INDEX work_sittings_open ON work_sittings (ends_at) WHERE closed_at IS NULL;

-- Whether timed work is still shut to these learners: none of them has started it or handed it in. Its words and files
-- are not shown to them, or to their parents, until then.
-- +goose StatementBegin
CREATE FUNCTION work_unopened(work bigint, learners bigint[]) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT a.time_limit_minutes IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM work_sittings t WHERE t.assessment_id = a.id AND t.student_id = ANY(learners))
       AND NOT EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = a.id AND s.student_id = ANY(learners) AND s.status <> 'in_progress')
    FROM assessments_assessment a WHERE a.id = work
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION work_unopened(bigint, bigint[]);
DROP TABLE work_sittings;
ALTER TABLE assessments_assessment DROP COLUMN time_limit_minutes;
