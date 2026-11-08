-- +goose Up
-- Open live classes: Maple-wide live classes and help sessions any learner can join (not a school's
-- class), which learners can add to their calendar. And learners' own reminders for anything on
-- their schedule, which the API delivers as notifications shortly before it starts.

CREATE TABLE open_classes (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title        text   NOT NULL CHECK (length(title) BETWEEN 3 AND 160),
    subject      text   NOT NULL CHECK (length(subject) BETWEEN 1 AND 60),
    kind         text   NOT NULL DEFAULT 'class' CHECK (kind IN ('class', 'help')),
    host_id      bigint REFERENCES accounts_user(id),
    -- Who hosts when no one teacher does ("Multiple Teachers").
    host_label   text   NOT NULL DEFAULT '',
    domain       text   CHECK (domain IN ('knowledge', 'skills', 'values')),
    starts_at    timestamptz NOT NULL,
    minutes      int    NOT NULL CHECK (minutes BETWEEN 10 AND 240),
    meeting_link text   NOT NULL,
    published    boolean NOT NULL DEFAULT true,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CHECK (host_id IS NOT NULL OR host_label <> '')
);
CREATE INDEX open_classes_start ON open_classes (starts_at) WHERE published;

CREATE TABLE open_class_saves (
    class_id   bigint NOT NULL REFERENCES open_classes(id),
    learner_id bigint NOT NULL REFERENCES accounts_user(id),
    saved_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (class_id, learner_id)
);

-- item names what it is for: 'live:<live session>', 'camp:<bootcamp session>' or 'open:<open class>'.
CREATE TABLE learner_reminders (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    bigint NOT NULL REFERENCES accounts_user(id),
    item       text   NOT NULL CHECK (item ~ '^(live|camp|open):[0-9]+$'),
    title      text   NOT NULL,
    starts_at  timestamptz NOT NULL,
    send_at    timestamptz NOT NULL,
    sent_at    timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, item)
);
CREATE INDEX learner_reminders_due ON learner_reminders (send_at) WHERE sent_at IS NULL;

-- +goose Down
DROP TABLE learner_reminders;
DROP TABLE open_class_saves;
DROP TABLE open_classes;
