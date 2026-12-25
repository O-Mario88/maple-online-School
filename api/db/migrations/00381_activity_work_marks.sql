-- +goose Up
-- The teacher's marks on the working of handed-in work (Edwin's marking workspace of 24 December 2026): a line is
-- highlighted, ticked or crossed, and commented on. They are kept apart from the learner's work, which is never
-- changed ("Preserve the original submission underneath all annotations"), and belong to the hand-in they were
-- made on, so work handed in again starts unmarked and the earlier marks stay on record. part is where the line
-- is: an answer to one of the activity's tasks (solve.0, solve.1, …) or the plain-text answer (response); line
-- counts the part's lines that are not blank, from 0.
CREATE TABLE activity_work_marks (
    attempt_id bigint NOT NULL REFERENCES activity_attempts (id) ON DELETE CASCADE,
    submission integer NOT NULL CHECK (submission >= 1),
    part text NOT NULL CHECK (part ~ '^(response|solve\.[0-9]{1,2})$'),
    line smallint NOT NULL CHECK (line BETWEEN 0 AND 999),
    highlighted boolean NOT NULL DEFAULT false,
    mark text CHECK (mark IN ('tick', 'cross')),
    marked_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    marked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (attempt_id, submission, part, line)
);

CREATE TABLE activity_work_comments (
    id bigserial PRIMARY KEY,
    attempt_id bigint NOT NULL REFERENCES activity_attempts (id) ON DELETE CASCADE,
    submission integer NOT NULL CHECK (submission >= 1),
    part text NOT NULL CHECK (part ~ '^(response|solve\.[0-9]{1,2})$'),
    line smallint NOT NULL CHECK (line BETWEEN 0 AND 999),
    author_id bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_work_comments_line ON activity_work_comments (attempt_id, submission, part, line, id);

-- A correction says what kind of error it corrects, from the list the design gives the teacher; '' for an
-- assessment that corrects nothing and for corrections recorded before the kinds were named.
ALTER TABLE activity_assessments ADD COLUMN correction_kind text NOT NULL DEFAULT ''
    CHECK (correction_kind IN ('', 'marking_error', 'total_miscalculated', 'valid_alternative', 'rubric_interpretation',
                               'missing_evidence', 'moderation', 'competency_level', 'other'));

-- +goose Down
ALTER TABLE activity_assessments DROP COLUMN correction_kind;
DROP TABLE activity_work_comments;
DROP TABLE activity_work_marks;
