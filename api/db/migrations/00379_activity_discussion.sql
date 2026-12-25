-- +goose Up
-- A study squad discusses an activity (Edwin's design of 24 December 2026, the Discussion tab of the learner's
-- activity page). The discussion is kept in the squad's own messages, so the class's teacher and the school's
-- leaders read and moderate it with the squad tools they already have (00376), and no second place for messages
-- is made.

-- The teacher's collaboration policy for an activity: its squads discuss it only after the work is handed in
-- (work assessed alone, the default), from the start (open), or not at all (closed). A second part is always
-- answered alone, whatever the policy.
ALTER TABLE learning_activities
    ADD COLUMN discussion text NOT NULL DEFAULT 'after_hand_in'
        CHECK (discussion IN ('after_hand_in', 'open', 'closed'));

-- A message of an activity's discussion names the activity; a message of the squad's own room names none.
--   parent_id      the message that began the thread a reply sits under.
--   from_staff     written by the class's teacher, not by a member.
--   after_hand_in  written for learners who have handed the work in: a learner still working is not sent it,
--                  because it may give the answer away or say what the second part asks.
--   pinned_at      when the class's teacher pinned it to the top of the discussion.
ALTER TABLE study_squad_messages
    ADD COLUMN activity_id   bigint REFERENCES learning_activities(id) ON DELETE CASCADE,
    ADD COLUMN parent_id     bigint REFERENCES study_squad_messages(id) ON DELETE CASCADE,
    ADD COLUMN from_staff    boolean NOT NULL DEFAULT false,
    ADD COLUMN after_hand_in boolean NOT NULL DEFAULT false,
    ADD COLUMN pinned_at     timestamptz,
    ADD CONSTRAINT study_squad_messages_thread_of_an_activity CHECK (activity_id IS NOT NULL OR
        (parent_id IS NULL AND NOT from_staff AND NOT after_hand_in AND pinned_at IS NULL));

CREATE INDEX study_squad_messages_activity ON study_squad_messages (squad_id, activity_id, id) WHERE activity_id IS NOT NULL;

-- +goose Down
DROP INDEX study_squad_messages_activity;
ALTER TABLE study_squad_messages
    DROP CONSTRAINT study_squad_messages_thread_of_an_activity,
    DROP COLUMN pinned_at, DROP COLUMN after_hand_in, DROP COLUMN from_staff, DROP COLUMN parent_id, DROP COLUMN activity_id;
ALTER TABLE learning_activities DROP COLUMN discussion;
