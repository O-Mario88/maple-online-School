-- +goose Up
-- A parent chooses a time to help their child with study a teacher set, and is reminded then (fault A25). A time chosen
-- before today is long past, so none of those is reminded of.
ALTER TABLE study_support_actions ADD COLUMN reminded_at timestamptz;
UPDATE study_support_actions SET reminded_at = now() WHERE action = 'schedule';
CREATE INDEX study_support_actions_to_remind ON study_support_actions (scheduled_for) WHERE action = 'schedule' AND reminded_at IS NULL;

-- +goose Down
DROP INDEX study_support_actions_to_remind;
ALTER TABLE study_support_actions DROP COLUMN reminded_at;
