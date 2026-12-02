-- +goose Up
-- The live classes a learner joined each week (Monday to Sunday in Kampala) while neither their plan
-- nor their schools' had live classes: after the free month they join two a week (internal/access).
-- A class is a school class's live session or one of Maple's open classes; joining the same class
-- again in the week is the same row, so it uses nothing more. Rows outlive a deleted class, which
-- still counted that week.
CREATE TABLE access_live_joins (
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    week_start date        NOT NULL CHECK (extract(isodow FROM week_start) = 1),
    kind       text        NOT NULL CHECK (kind IN ('session', 'open')),
    class_id   bigint      NOT NULL,
    joined_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, week_start, kind, class_id)
);

-- +goose Down
DROP TABLE access_live_joins;
