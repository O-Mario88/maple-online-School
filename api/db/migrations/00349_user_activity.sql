-- +goose Up
-- Maple Command › Users & Growth › Engagement (Edwin's references of 21 Dec 2026): which days people used Maple, and
-- how long they spent learning there.

-- One row a person a day. The app reports each minute it is open and in front, saying which part of Maple is on
-- screen; the minutes are of learning only, so a day with none is a day Maple was opened for something else. The same
-- minute reported from two devices or tabs counts once. A visit is a new one after another part of Maple or a break.
CREATE TABLE user_activity_days (
    user_id bigint NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    day date NOT NULL,
    -- What they were on when the day began.
    platform text NOT NULL CHECK (platform IN ('web', 'ios', 'android')),
    reading_min smallint NOT NULL DEFAULT 0,
    reading_visits smallint NOT NULL DEFAULT 0,
    video_min smallint NOT NULL DEFAULT 0,
    video_visits smallint NOT NULL DEFAULT 0,
    live_min smallint NOT NULL DEFAULT 0,
    live_visits smallint NOT NULL DEFAULT 0,
    practice_min smallint NOT NULL DEFAULT 0,
    practice_visits smallint NOT NULL DEFAULT 0,
    squads_min smallint NOT NULL DEFAULT 0,
    squads_visits smallint NOT NULL DEFAULT 0,
    -- The last report: when, and the part of Maple it named ('' for none of the five).
    area text NOT NULL DEFAULT '',
    seen_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day)
);
CREATE INDEX user_activity_days_day ON user_activity_days (day);

-- When a family first opened its weekly digest.
ALTER TABLE digest_links ADD COLUMN opened_at timestamptz;

-- +goose Down
ALTER TABLE digest_links DROP COLUMN opened_at;
DROP TABLE user_activity_days;
