-- +goose Up
-- Study sessions a teacher plans for a squad (audit of 24 December 2026, F-71 and S08). Every session asks one question
-- the squad answers in its own room until a day everyone is told, and may have a Teams call besides. A session that
-- loses its call stays the same session, in writing. Rows without a start are the design's own samples.
ALTER TABLE study_squad_sessions
    ADD COLUMN question        text        NOT NULL DEFAULT '' CHECK (length(question) <= 500),
    ADD COLUMN agenda          text        NOT NULL DEFAULT '' CHECK (length(agenda) <= 1000),
    ADD COLUMN facilitator_id  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN activity_id     bigint      REFERENCES learning_activities(id) ON DELETE SET NULL,
    ADD COLUMN message_id      bigint      REFERENCES study_squad_messages(id) ON DELETE SET NULL,
    ADD COLUMN starts_at       timestamptz,
    ADD COLUMN ends_at         timestamptz,
    ADD COLUMN respond_by      timestamptz,
    ADD COLUMN way             text        NOT NULL DEFAULT 'written' CHECK (way IN ('call', 'written')),
    ADD COLUMN meeting_link    text        NOT NULL DEFAULT '' CHECK (length(meeting_link) <= 500),
    ADD COLUMN link_set_at     timestamptz,
    ADD COLUMN written_because text        NOT NULL DEFAULT '' CHECK (length(written_because) <= 300),
    ADD COLUMN status          text        NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'closed', 'cancelled')),
    ADD COLUMN summary         text        NOT NULL DEFAULT '' CHECK (length(summary) <= 500),
    ADD COLUMN unresolved      text        NOT NULL DEFAULT '' CHECK (length(unresolved) <= 500),
    ADD COLUMN next_action     text        NOT NULL DEFAULT '' CHECK (length(next_action) <= 300),
    ADD COLUMN planned_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN closed_at       timestamptz,
    ADD CONSTRAINT study_squad_sessions_times CHECK (
        (starts_at IS NULL AND ends_at IS NULL AND respond_by IS NULL) OR (starts_at < ends_at AND ends_at <= respond_by)),
    ADD CONSTRAINT study_squad_sessions_call_has_link CHECK ((way = 'call') = (meeting_link <> '')),
    ADD CONSTRAINT study_squad_sessions_closed_says_what CHECK (status <> 'closed' OR (summary <> '' AND closed_at IS NOT NULL));
CREATE INDEX study_squad_sessions_facilitator ON study_squad_sessions (facilitator_id) WHERE facilitator_id IS NOT NULL;
CREATE INDEX study_squad_sessions_activity ON study_squad_sessions (activity_id) WHERE activity_id IS NOT NULL;
CREATE INDEX study_squad_sessions_message ON study_squad_sessions (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX study_squad_sessions_planned_by ON study_squad_sessions (planned_by) WHERE planned_by IS NOT NULL;

-- A learner who was given a session's call link. Maple can't see who is in a Teams call, so this is never attendance.
CREATE TABLE study_squad_session_links (
    session_id bigint      NOT NULL REFERENCES study_squad_sessions(id) ON DELETE CASCADE,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    opened_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, user_id)
);
CREATE INDEX study_squad_session_links_user ON study_squad_session_links (user_id);

ALTER TABLE study_squad_messages ADD COLUMN session_id bigint REFERENCES study_squad_sessions(id) ON DELETE SET NULL;
CREATE INDEX study_squad_messages_session ON study_squad_messages (session_id) WHERE session_id IS NOT NULL;

ALTER TABLE learner_reminders DROP CONSTRAINT learner_reminders_item_check;
ALTER TABLE learner_reminders ADD CONSTRAINT learner_reminders_item_check CHECK (item ~ '^(live|camp|open|tutoring|squad):[0-9]+$');

-- +goose Down
ALTER TABLE learner_reminders DROP CONSTRAINT learner_reminders_item_check;
ALTER TABLE learner_reminders ADD CONSTRAINT learner_reminders_item_check CHECK (item ~ '^(live|camp|open|tutoring):[0-9]+$') NOT VALID;
ALTER TABLE study_squad_messages DROP COLUMN session_id;
DROP TABLE study_squad_session_links;
ALTER TABLE study_squad_sessions
    DROP CONSTRAINT study_squad_sessions_closed_says_what, DROP CONSTRAINT study_squad_sessions_call_has_link,
    DROP CONSTRAINT study_squad_sessions_times,
    DROP COLUMN closed_at, DROP COLUMN planned_by, DROP COLUMN next_action, DROP COLUMN unresolved, DROP COLUMN summary,
    DROP COLUMN status, DROP COLUMN written_because, DROP COLUMN link_set_at, DROP COLUMN meeting_link, DROP COLUMN way,
    DROP COLUMN respond_by, DROP COLUMN ends_at, DROP COLUMN starts_at, DROP COLUMN message_id, DROP COLUMN activity_id,
    DROP COLUMN facilitator_id, DROP COLUMN agenda, DROP COLUMN question;
