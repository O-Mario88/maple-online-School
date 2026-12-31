-- What a learner opened on the Free plan: five video lessons and ten past papers a month (live classes are counted by
-- the week in access_live_joins, and library books have no limit). Something opened once stays open for its month.

-- +goose Up
CREATE TABLE access_free_opens (
    user_id   bigint      NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    month     date        NOT NULL CHECK (extract(day FROM month) = 1),
    kind      text        NOT NULL CHECK (kind IN ('lesson', 'paper')),
    item      text        NOT NULL CHECK (length(item) BETWEEN 1 AND 80),
    opened_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, month, kind, item)
);

-- +goose Down
DROP TABLE access_free_opens;
