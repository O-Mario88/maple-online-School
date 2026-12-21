-- +goose Up
-- A booked tutoring session sits on the learner's Live Classes schedule, so it can have a reminder like the rest.
ALTER TABLE learner_reminders DROP CONSTRAINT learner_reminders_item_check;
ALTER TABLE learner_reminders ADD CONSTRAINT learner_reminders_item_check CHECK (item ~ '^(live|camp|open|tutoring):[0-9]+$');

-- +goose Down
ALTER TABLE learner_reminders DROP CONSTRAINT learner_reminders_item_check;
ALTER TABLE learner_reminders ADD CONSTRAINT learner_reminders_item_check CHECK (item ~ '^(live|camp|open):[0-9]+$') NOT VALID;
