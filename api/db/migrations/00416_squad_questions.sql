-- +goose Up
-- Questions in a squad's own room (audit of 24 December 2026, F-69 and S05): a message may ask a question, answer or
-- challenge another, and point at a page of a book, a moment of a video or a question of a paper the squad may open.
ALTER TABLE study_squad_messages DROP CONSTRAINT study_squad_messages_thread_of_an_activity;
ALTER TABLE study_squad_messages
    ADD CONSTRAINT study_squad_messages_after_hand_in_of_an_activity CHECK (activity_id IS NOT NULL OR NOT after_hand_in),
    ADD COLUMN kind        text NOT NULL DEFAULT 'message' CHECK (kind IN ('message', 'question', 'challenge')),
    ADD COLUMN source_ref  text NOT NULL DEFAULT '' CHECK (length(source_ref) <= 200),
    ADD COLUMN source_at   integer CHECK (source_at BETWEEN 0 AND 100000),
    ADD COLUMN answered_at timestamptz,
    ADD COLUMN answered_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN reopened_at timestamptz,
    ADD COLUMN client_key  text NOT NULL DEFAULT '' CHECK (length(client_key) <= 80),
    ADD CONSTRAINT study_squad_messages_challenge_of_one CHECK (kind <> 'challenge' OR parent_id IS NOT NULL),
    ADD CONSTRAINT study_squad_messages_answered_question CHECK (kind = 'question' OR (answered_at IS NULL AND reopened_at IS NULL)),
    ADD CONSTRAINT study_squad_messages_place_of_a_source CHECK (source_at IS NULL OR source_ref <> '');
CREATE UNIQUE INDEX study_squad_messages_sent_once ON study_squad_messages (sender_user_id, client_key) WHERE client_key <> '';
CREATE INDEX study_squad_messages_parent ON study_squad_messages (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX study_squad_messages_answered_by ON study_squad_messages (answered_by) WHERE answered_by IS NOT NULL;

-- A photograph or PDF of working sent with a message. The squad sees neither until a moderator has looked.
CREATE TABLE study_squad_message_files (
    message_id   bigint PRIMARY KEY REFERENCES study_squad_messages(id) ON DELETE CASCADE,
    name         text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'application/pdf')),
    bytes        bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 10485760)
);

-- +goose Down
DROP TABLE study_squad_message_files;
DROP INDEX study_squad_messages_answered_by;
DROP INDEX study_squad_messages_parent;
DROP INDEX study_squad_messages_sent_once;
ALTER TABLE study_squad_messages
    DROP CONSTRAINT study_squad_messages_place_of_a_source,
    DROP CONSTRAINT study_squad_messages_answered_question,
    DROP CONSTRAINT study_squad_messages_challenge_of_one,
    DROP COLUMN client_key,
    DROP COLUMN reopened_at,
    DROP COLUMN answered_by,
    DROP COLUMN answered_at,
    DROP COLUMN source_at,
    DROP COLUMN source_ref,
    DROP COLUMN kind,
    DROP CONSTRAINT study_squad_messages_after_hand_in_of_an_activity;
UPDATE study_squad_messages SET parent_id = NULL WHERE activity_id IS NULL;
ALTER TABLE study_squad_messages ADD CONSTRAINT study_squad_messages_thread_of_an_activity
    CHECK (activity_id IS NOT NULL OR (parent_id IS NULL AND NOT after_hand_in));
