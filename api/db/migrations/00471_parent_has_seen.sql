-- +goose Up
-- A parent can say they have seen what was set for their child, before they have helped with it. It changes nothing of
-- the learner's work.
ALTER TABLE study_support_actions DROP CONSTRAINT study_support_actions_action_check;
ALTER TABLE study_support_actions ADD CONSTRAINT study_support_actions_action_check CHECK (action IN ('schedule', 'tried', 'other_format', 'request_help', 'seen'));

-- +goose Down
-- What parents said they saw is kept, and no more of it is taken.
ALTER TABLE study_support_actions DROP CONSTRAINT study_support_actions_action_check;
ALTER TABLE study_support_actions ADD CONSTRAINT study_support_actions_action_check CHECK (action IN ('schedule', 'tried', 'other_format', 'request_help')) NOT VALID;
