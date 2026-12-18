-- +goose Up
-- A learner's switches on their account page (internal/account). A learner without a row has Maple's
-- defaults: full video, downloads on Wi-Fi only, no study reminders, shown on squad leaderboards, no SMS.
CREATE TABLE learner_settings (
    account_id          bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    -- Maple's own live room opens on audio and the whiteboard, with the data saver on (not Teams).
    low_data            boolean     NOT NULL DEFAULT false,
    -- The app won't download a lesson over mobile data.
    wifi_only_downloads boolean     NOT NULL DEFAULT true,
    -- A note at the learner's study time each day (internal/reminders).
    study_reminders     boolean     NOT NULL DEFAULT false,
    -- Squad mates see the learner's points on the leaderboard.
    squad_leaderboard   boolean     NOT NULL DEFAULT true,
    -- Teachers' messages to the learner also go by SMS to the account's phone (sms_outbox).
    sms_from_teachers   boolean     NOT NULL DEFAULT false,
    updated_at          timestamptz NOT NULL DEFAULT now()
);

-- One study reminder a day at most: the day (in the school's time zone) each learner was reminded.
CREATE TABLE study_reminder_sends (
    account_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    day        date        NOT NULL,
    sent_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, day)
);

-- A teacher's message to a learner who asked for SMS is recorded in sms_outbox (00120) for the learner's own
-- account, provider 'sandbox': Maple has no SMS provider yet, so nothing leaves the machine.
ALTER TABLE sms_outbox ADD COLUMN account_id bigint REFERENCES accounts_user(id) ON DELETE CASCADE;
ALTER TABLE sms_outbox DROP CONSTRAINT sms_outbox_purpose_check;
ALTER TABLE sms_outbox ADD CONSTRAINT sms_outbox_purpose_check CHECK (purpose IN ('claim_code', 'teacher_message'));
CREATE INDEX sms_outbox_account ON sms_outbox (account_id, created_at DESC) WHERE account_id IS NOT NULL;

-- +goose Down
DROP INDEX sms_outbox_account;
DELETE FROM sms_outbox WHERE purpose = 'teacher_message';
ALTER TABLE sms_outbox DROP CONSTRAINT sms_outbox_purpose_check;
ALTER TABLE sms_outbox ADD CONSTRAINT sms_outbox_purpose_check CHECK (purpose IN ('claim_code'));
ALTER TABLE sms_outbox DROP COLUMN account_id;
DROP TABLE study_reminder_sends;
DROP TABLE learner_settings;
