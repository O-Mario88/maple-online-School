-- A teacher sets a past paper for a class and marks its written answers.
--
-- A set paper is an assignment that names a practice paper, open from opens_at until its due time. Learners sit it in the
-- exam simulator on the server's clock, and what they hand in is the assignment's submission. Multiple choice is marked
-- by Maple. A written question has a marking guide, and the teacher gives the marks of each line of it.

-- +goose Up
ALTER TABLE practice_questions
    ADD COLUMN kind  text    NOT NULL DEFAULT 'choice' CHECK (kind IN ('choice', 'written')),
    ADD COLUMN marks integer NOT NULL DEFAULT 1 CHECK (marks BETWEEN 1 AND 100),
    -- [{"says", "marks"}]: what earns each mark of a written question.
    ADD COLUMN guide jsonb   NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(guide) = 'array'),
    DROP CONSTRAINT practice_questions_check,
    DROP CONSTRAINT practice_questions_options_check,
    ADD CONSTRAINT practice_questions_answered_by CHECK (CASE kind
        WHEN 'choice' THEN cardinality(options) BETWEEN 2 AND 6 AND answer >= 0 AND answer < cardinality(options)
        ELSE cardinality(options) = 0 AND answer = 0 AND jsonb_array_length(guide) BETWEEN 1 AND 20 END);

ALTER TABLE assessments_assessment
    ADD COLUMN practice_paper_id bigint REFERENCES practice_papers (id),
    ADD COLUMN opens_at          timestamptz,
    -- Timed: the paper's own minutes, as in the exam. Otherwise any time until it closes.
    ADD COLUMN paper_timed       boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT assessments_assessment_paper_times CHECK (practice_paper_id IS NULL OR NOT is_published
        OR (opens_at IS NOT NULL AND due_at IS NOT NULL AND opens_at < due_at));
CREATE INDEX assessments_assessment_paper ON assessments_assessment (practice_paper_id, due_at) WHERE practice_paper_id IS NOT NULL;

ALTER TABLE practice_attempts
    -- The assignment this sitting is for; null for the learner's own practice.
    ADD COLUMN assessment_id bigint REFERENCES assessments_assessment (id) ON DELETE SET NULL,
    -- {"<question number>": "<what the learner wrote>"}
    ADD COLUMN written       jsonb  NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(written) = 'object');
CREATE INDEX practice_attempts_set ON practice_attempts (assessment_id, user_id) WHERE assessment_id IS NOT NULL;
CREATE INDEX practice_attempts_set_open ON practice_attempts (ends_at) WHERE assessment_id IS NOT NULL AND NOT completed AND NOT set_aside;

-- The marks a teacher gives a written answer, line by line of its guide. They reach the learner with the paper's result,
-- which keeps its own copy (grading_graderecord.rubric_scores), so one changed later is not theirs until it is sent again.
CREATE TABLE paper_answer_marks (
    submission_id bigint      NOT NULL REFERENCES assessments_submission (id) ON DELETE CASCADE,
    n             integer     NOT NULL,
    awards        integer[]   NOT NULL,
    marks         integer     NOT NULL CHECK (marks >= 0),
    marked_by_id  bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    marked_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (submission_id, n)
);

-- A squad can't talk about a paper one of its learners has still to sit in class.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION study_squad_talk_opens(which bigint, about text) RETURNS date LANGUAGE sql STABLE AS $$
    SELECT max(w.opens) FROM (
        SELECT CASE WHEN r.due_on IS NULL THEN 'infinity'::date ELSE r.due_on + 1 END AS opens
          FROM practice_papers p
          JOIN study_recommendations r ON r.resource_ref = 'paper:' || p.id AND r.resource_kind = 'past_paper' AND r.timed AND r.status = 'active'
          JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.state <> 'removed'
           AND (r.due_on >= (now() AT TIME ZONE 'Africa/Kampala')::date
                OR (r.due_on IS NULL AND rr.state <> 'attempted' AND rr.own_state <> 'attempted'))
          JOIN study_squad_standing_members m ON m.squad_id = which AND m.user_id = rr.learner_id
         WHERE about LIKE 'paper:%' AND p.board = split_part(substr(about, 7), '/', 1) AND p.subject = split_part(about, '/', 2)
           AND p.year::text = split_part(about, '/', 3)
        UNION ALL
        SELECT (a.due_at AT TIME ZONE 'Africa/Kampala')::date + 1
          FROM practice_papers p
          JOIN assessments_assessment a ON a.practice_paper_id = p.id AND a.is_published
           AND (a.due_at AT TIME ZONE 'Africa/Kampala')::date >= (now() AT TIME ZONE 'Africa/Kampala')::date
          JOIN study_squad_standing_members m ON m.squad_id = which
         WHERE about LIKE 'paper:%' AND p.board = split_part(substr(about, 7), '/', 1) AND p.subject = split_part(about, '/', 2)
           AND p.year::text = split_part(about, '/', 3) AND a.id IN (SELECT l.assessment_id FROM learner_work(ARRAY[m.user_id]) l)) w
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION study_squad_talk_opens(which bigint, about text) RETURNS date LANGUAGE sql STABLE AS $$
    SELECT max(CASE WHEN r.due_on IS NULL THEN 'infinity'::date ELSE r.due_on + 1 END)
      FROM practice_papers p
      JOIN study_recommendations r ON r.resource_ref = 'paper:' || p.id AND r.resource_kind = 'past_paper' AND r.timed AND r.status = 'active'
      JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.state <> 'removed'
       AND (r.due_on >= (now() AT TIME ZONE 'Africa/Kampala')::date
            OR (r.due_on IS NULL AND rr.state <> 'attempted' AND rr.own_state <> 'attempted'))
      JOIN study_squad_standing_members m ON m.squad_id = which AND m.user_id = rr.learner_id
     WHERE about LIKE 'paper:%' AND p.board = split_part(substr(about, 7), '/', 1) AND p.subject = split_part(about, '/', 2)
       AND p.year::text = split_part(about, '/', 3)
$$;
-- +goose StatementEnd
DROP TABLE paper_answer_marks;
ALTER TABLE practice_attempts DROP COLUMN written, DROP COLUMN assessment_id;
ALTER TABLE assessments_assessment DROP CONSTRAINT assessments_assessment_paper_times, DROP COLUMN paper_timed, DROP COLUMN opens_at, DROP COLUMN practice_paper_id;
DELETE FROM practice_questions WHERE kind = 'written';
ALTER TABLE practice_questions DROP CONSTRAINT practice_questions_answered_by, DROP COLUMN guide, DROP COLUMN marks, DROP COLUMN kind,
    ADD CONSTRAINT practice_questions_options_check CHECK (cardinality(options) BETWEEN 2 AND 6),
    ADD CONSTRAINT practice_questions_check CHECK (answer >= 0 AND answer < cardinality(options));
