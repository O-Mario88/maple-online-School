-- +goose Up
-- The moderation of study squads (Edwin's Study Squad Management specification of 24 December 2026): a queue of what
-- learners reported and what Maple held, each decided once, and what a teacher does to a message.

-- A held message is seen only by the people who look after the squad. A teacher also writes and pins in the squad's
-- own room now, so only a reply and "after hand-in" still need an activity.
ALTER TABLE study_squad_messages
    ADD COLUMN held_at     timestamptz,
    ADD COLUMN verified_at timestamptz,
    ADD COLUMN correction  text NOT NULL DEFAULT '' CHECK (length(correction) <= 500),
    DROP CONSTRAINT study_squad_messages_thread_of_an_activity,
    ADD CONSTRAINT study_squad_messages_thread_of_an_activity
        CHECK (activity_id IS NOT NULL OR (parent_id IS NULL AND NOT after_hand_in)),
    DROP CONSTRAINT study_squad_messages_removed_reason_check,
    ADD CONSTRAINT study_squad_messages_removed_reason_check CHECK (length(removed_reason) <= 1000);

-- One case for a message however many learners report it, and one for the squad itself. An escalated case waits for
-- the school's safeguarding leads; everything a moderator wrote is kept.
CREATE TABLE study_squad_cases (
    id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    squad_id        bigint      NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    message_id      bigint      REFERENCES study_squad_messages(id) ON DELETE CASCADE,
    kind            text        NOT NULL CHECK (kind IN ('report', 'link', 'file', 'staff')),
    opened_at       timestamptz NOT NULL DEFAULT now(),
    escalated_at    timestamptz,
    escalated_by    bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    escalation_note text        NOT NULL DEFAULT '' CHECK (length(escalation_note) <= 1000),
    decision        text        CHECK (decision IN ('keep', 'remove')),
    decided_at      timestamptz,
    decided_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    note            text        NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
    CONSTRAINT study_squad_cases_decided CHECK ((decision IS NULL) = (decided_at IS NULL))
);
CREATE UNIQUE INDEX study_squad_cases_open_message ON study_squad_cases (message_id) WHERE decided_at IS NULL AND message_id IS NOT NULL;
CREATE UNIQUE INDEX study_squad_cases_open_squad ON study_squad_cases (squad_id) WHERE decided_at IS NULL AND message_id IS NULL;
CREATE INDEX study_squad_cases_squad ON study_squad_cases (squad_id, opened_at DESC);
CREATE INDEX study_squad_cases_message ON study_squad_cases (message_id);

ALTER TABLE study_squad_reports
    ADD COLUMN case_id bigint REFERENCES study_squad_cases(id) ON DELETE CASCADE,
    DROP CONSTRAINT study_squad_reports_resolution_check,
    ADD CONSTRAINT study_squad_reports_resolution_check CHECK (length(resolution) <= 1000);

-- Reports made before the queue: the open ones wait in it together, and each answered one keeps its answer.
INSERT INTO study_squad_cases (squad_id, message_id, kind, opened_at)
SELECT squad_id, message_id, 'report', min(created_at) FROM study_squad_reports WHERE resolved_at IS NULL GROUP BY squad_id, message_id;
UPDATE study_squad_reports r SET case_id = c.id FROM study_squad_cases c
 WHERE r.resolved_at IS NULL AND c.squad_id = r.squad_id AND c.message_id IS NOT DISTINCT FROM r.message_id;
CREATE INDEX study_squad_reports_case ON study_squad_reports (case_id);

ALTER TABLE study_squad_events
    ADD COLUMN case_id bigint REFERENCES study_squad_cases(id) ON DELETE SET NULL,
    DROP CONSTRAINT study_squad_events_reason_check,
    ADD CONSTRAINT study_squad_events_reason_check CHECK (length(reason) <= 1000);

-- +goose Down
ALTER TABLE study_squad_events DROP COLUMN case_id;
DROP INDEX study_squad_reports_case;
ALTER TABLE study_squad_reports DROP COLUMN case_id;
DROP TABLE study_squad_cases;
-- Without the column a held message would be shown to the squad, so it counts as taken out.
UPDATE study_squad_messages SET removed_at = COALESCE(removed_at, held_at) WHERE held_at IS NOT NULL;
ALTER TABLE study_squad_messages
    DROP CONSTRAINT study_squad_messages_thread_of_an_activity,
    DROP COLUMN correction, DROP COLUMN verified_at, DROP COLUMN held_at;
-- The old rule holds for new rows; a teacher's messages in a squad's room stay.
ALTER TABLE study_squad_messages ADD CONSTRAINT study_squad_messages_thread_of_an_activity
    CHECK (activity_id IS NOT NULL OR (parent_id IS NULL AND NOT from_staff AND NOT after_hand_in AND pinned_at IS NULL)) NOT VALID;
