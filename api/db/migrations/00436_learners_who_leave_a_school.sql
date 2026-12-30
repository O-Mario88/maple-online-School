-- +goose Up
-- A learner's place at a school ending (audit A71): moving to another school or leaving school, with their last day and
-- why. One planned ahead waits with ended_at empty until the last day has passed; cancelled_at is the school keeping
-- them, or taking them back. Their marks, report cards and work stay.
CREATE TABLE learner_departures (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    learner_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind         text        NOT NULL CHECK (kind IN ('transfer', 'left')),
    new_school   text        NOT NULL DEFAULT '' CHECK (length(new_school) <= 200),
    last_day     date        NOT NULL,
    reason       text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
    class_name   text        NOT NULL DEFAULT '',
    recorded_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    recorded_at  timestamptz NOT NULL DEFAULT now(),
    ended_at     timestamptz,
    cancelled_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    cancelled_at timestamptz,
    CHECK (kind = 'transfer' OR new_school = '')
);
CREATE UNIQUE INDEX learner_departures_standing ON learner_departures (school_id, learner_id) WHERE cancelled_at IS NULL;
CREATE INDEX learner_departures_learner ON learner_departures (learner_id);
CREATE INDEX learner_departures_due ON learner_departures (last_day) WHERE ended_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX learner_departures_recorded_by ON learner_departures (recorded_by) WHERE recorded_by IS NOT NULL;
CREATE INDEX learner_departures_cancelled_by ON learner_departures (cancelled_by) WHERE cancelled_by IS NOT NULL;

-- +goose Down
DROP TABLE learner_departures;
