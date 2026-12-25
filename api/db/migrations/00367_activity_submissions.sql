-- +goose Up
-- Each hand-in of an activity, kept as the learner made it (docs/learning-framework.md, section 4, step 2). An
-- attempt is one row that the learner edits in place once it is returned for improvement, so without this the work
-- as first handed in is gone when they improve it. number is the attempt's count of hand-ins at that moment and
-- revision the attempt's revision, so a teacher's assessment can be read against the work it was made on.
CREATE TABLE activity_submissions (
    id              bigserial   PRIMARY KEY,
    attempt_id      bigint      NOT NULL REFERENCES activity_attempts(id) ON DELETE CASCADE,
    number          integer     NOT NULL CHECK (number >= 1),
    revision        integer     NOT NULL CHECK (revision >= 0),
    plan            text        NOT NULL,
    response        text        NOT NULL,
    evidence        jsonb       NOT NULL,
    self_assessment jsonb       NOT NULL,
    submitted_at    timestamptz NOT NULL,
    UNIQUE (attempt_id, number)
);

-- Work handed in before this table and not changed since is still what was handed in: work waiting to be assessed,
-- and assessed work. Work that was returned may have been edited since, so its earlier hand-ins are not known and
-- none is made up for it.
INSERT INTO activity_submissions (attempt_id, number, revision, plan, response, evidence, self_assessment, submitted_at)
SELECT id, submissions, revision, plan, response, evidence, self_assessment, submitted_at
FROM activity_attempts
WHERE status IN ('submitted', 'assessed') AND submissions >= 1 AND submitted_at IS NOT NULL;

-- +goose Down
DROP TABLE activity_submissions;
