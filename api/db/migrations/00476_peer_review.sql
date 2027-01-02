-- +goose Up
-- Work whose learners read each other's: once it is due, each who handed it in reads two classmates' typed work
-- without names. builder_config.peer_review on older work was a switch nothing read, so it asks for nothing.
ALTER TABLE assessments_assessment
    ADD COLUMN peer_review boolean NOT NULL DEFAULT false,
    ADD COLUMN peer_review_told_at timestamptz; -- when its learners were told that reviewing had opened

-- One learner's review of a classmate's work. It never carries a mark. decision is the teacher's: shared with the
-- classmate, or held back; left open, it reaches them with their mark.
CREATE TABLE peer_reviews (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    submission_id bigint NOT NULL REFERENCES assessments_submission(id) ON DELETE CASCADE,
    reviewer_id   bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    started_at    timestamptz NOT NULL DEFAULT now(),
    strengths     text NOT NULL DEFAULT '',
    improve       text NOT NULL DEFAULT '',
    criteria      jsonb NOT NULL DEFAULT '{}',
    given_at      timestamptz,
    decision      text CHECK (decision IN ('shared', 'held')),
    decided_by_id bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    decided_at    timestamptz,
    UNIQUE (submission_id, reviewer_id)
);
CREATE INDEX peer_reviews_reviewer ON peer_reviews (reviewer_id);
CREATE INDEX peer_reviews_decided_by ON peer_reviews (decided_by_id);

-- +goose Down
DROP TABLE peer_reviews;
ALTER TABLE assessments_assessment DROP COLUMN peer_review_told_at, DROP COLUMN peer_review;
