-- +goose Up
-- What the squad's page only drew (audit of 24 December 2026, F-60 to F-62): a reaction to a message, and which of the
-- squad's notices a learner wants.
CREATE TABLE study_squad_reactions (
    message_id bigint      NOT NULL REFERENCES study_squad_messages(id) ON DELETE CASCADE,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    emoji      text        NOT NULL CHECK (emoji IN ('👍', '❤️')),
    reacted_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, user_id, emoji)
);
CREATE INDEX study_squad_reactions_user ON study_squad_reactions (user_id);

-- As the page has always drawn them: new messages and study sessions on, the Sunday summary off. goal_told_on is the
-- last Sunday the learner was sent it.
ALTER TABLE study_squad_members
    ADD COLUMN tell_chat     boolean NOT NULL DEFAULT true,
    ADD COLUMN tell_sessions boolean NOT NULL DEFAULT true,
    ADD COLUMN tell_goal     boolean NOT NULL DEFAULT false,
    ADD COLUMN goal_told_on  date;

-- +goose Down
ALTER TABLE study_squad_members
    DROP COLUMN goal_told_on,
    DROP COLUMN tell_goal,
    DROP COLUMN tell_sessions,
    DROP COLUMN tell_chat;
DROP TABLE study_squad_reactions;
