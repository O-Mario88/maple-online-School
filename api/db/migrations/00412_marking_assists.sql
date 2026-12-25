-- +goose Up
-- What the marking assistant suggested for a piece of handed-in work, and what the teacher did with it (audit of 24
-- December 2026, stage 9.1). A suggestion is never a mark: marks are written only when a teacher saves them. One is
-- kept for each version of the work, so work handed in again is read afresh. It goes when the work goes.
CREATE TABLE marking_assists (
    id              bigserial   PRIMARY KEY,
    attempt_id      bigint      REFERENCES activity_attempts (id) ON DELETE CASCADE,
    submission_id   bigint      REFERENCES assessments_submission (id) ON DELETE CASCADE,
    work_version    text        NOT NULL CHECK (length(work_version) BETWEEN 1 AND 80),
    status          text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
    tries           smallint    NOT NULL DEFAULT 1,
    -- Who wrote it, so a teacher's decision can be read against the version that made the suggestion.
    provider        text        NOT NULL,
    model           text        NOT NULL,
    prompt_version  text        NOT NULL,
    -- A digest of what was sent. The text itself, which has no names in it, is not kept twice.
    sent_digest     text        NOT NULL DEFAULT '',
    input_tokens    bigint      NOT NULL DEFAULT 0,
    output_tokens   bigint      NOT NULL DEFAULT 0,
    suggestion      jsonb,
    problem         text        NOT NULL DEFAULT '',
    requested_by    bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    requested_at    timestamptz NOT NULL DEFAULT now(),
    finished_at     timestamptz,
    decision        text        NOT NULL DEFAULT '' CHECK (decision IN ('', 'accepted', 'amended', 'rejected')),
    decision_reason text        NOT NULL DEFAULT '' CHECK (length(decision_reason) <= 500),
    -- The teacher's marks by criterion, beside the suggested ones.
    final_marks     jsonb,
    decided_by      bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    decided_at      timestamptz,
    CHECK (num_nonnulls(attempt_id, submission_id) = 1),
    CHECK ((status = 'ready') = (suggestion IS NOT NULL)),
    CHECK ((decision = '') = (decided_at IS NULL)),
    UNIQUE (attempt_id, work_version),
    UNIQUE (submission_id, work_version)
);
CREATE INDEX marking_assists_requested_by ON marking_assists (requested_by) WHERE requested_by IS NOT NULL;
CREATE INDEX marking_assists_decided_by ON marking_assists (decided_by) WHERE decided_by IS NOT NULL;

-- +goose Down
DROP TABLE marking_assists;
