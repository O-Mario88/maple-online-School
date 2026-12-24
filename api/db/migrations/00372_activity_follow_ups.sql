-- +goose Up
-- An independent follow-up (docs/learning-framework.md, section 4, step 6): some days after a piece of work is
-- assessed, the learner does a different task on an outcome it was assessed on, without prompts, and the result is
-- reported apart from the first work.
--
-- The task is an activity kept out of learners' lists (follow_up_only): nobody meets it until a teacher schedules it
-- for them and its window opens, so it is new to the learner when they do it.
ALTER TABLE learning_activities
    ADD COLUMN follow_up_only boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT learning_activities_follow_up_kind CHECK (NOT follow_up_only OR kind IN ('integration', 'practical'));

-- One follow-up of a piece of work. status keeps what happened: scheduled until the learner hands the task in,
-- completed when that is inside the window and completed_late when it is after it, cancelled when a teacher calls it
-- off. A scheduled follow-up whose window has passed is a missed one; it is read from the dates, since a learner may
-- still hand it in late.
CREATE TABLE activity_follow_ups (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_attempt_id bigint NOT NULL REFERENCES activity_attempts(id) ON DELETE CASCADE,
    learner_id        bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    purpose           text NOT NULL CHECK (purpose IN ('transfer')),
    activity_id       bigint NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    opens_at          timestamptz NOT NULL,
    due_at            timestamptz NOT NULL,
    status            text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'completed_late', 'cancelled')),
    attempt_id        bigint REFERENCES activity_attempts(id) ON DELETE SET NULL,
    completed_at      timestamptz,
    scheduled_by      bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at        timestamptz NOT NULL DEFAULT now(),
    cancelled_by      bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    cancelled_at      timestamptz,
    cancel_reason     text NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 500),
    CONSTRAINT activity_follow_ups_window CHECK (due_at > opens_at),
    CONSTRAINT activity_follow_ups_completed CHECK ((status IN ('completed', 'completed_late')) = (completed_at IS NOT NULL)),
    CONSTRAINT activity_follow_ups_cancelled CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);

-- One follow-up of a purpose stands for a piece of work, and a task follows one piece of a learner's work; a
-- cancelled one leaves room for another.
CREATE UNIQUE INDEX activity_follow_ups_one_per_purpose ON activity_follow_ups (source_attempt_id, purpose) WHERE status <> 'cancelled';
CREATE UNIQUE INDEX activity_follow_ups_one_per_task ON activity_follow_ups (learner_id, activity_id) WHERE status <> 'cancelled';
CREATE INDEX activity_follow_ups_learner ON activity_follow_ups (learner_id, opens_at);
CREATE INDEX activity_follow_ups_source ON activity_follow_ups (source_attempt_id);
CREATE INDEX activity_follow_ups_activity ON activity_follow_ups (activity_id);
CREATE INDEX activity_follow_ups_attempt ON activity_follow_ups (attempt_id) WHERE attempt_id IS NOT NULL;

-- +goose Down
DROP TABLE activity_follow_ups;
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_follow_up_kind, DROP COLUMN follow_up_only;
