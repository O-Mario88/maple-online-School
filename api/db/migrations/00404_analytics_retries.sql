-- +goose Up
-- An event the analytics could not take is tried again later and later, for as long as it takes. It used to be given up
-- after five tries, about a minute, so any longer outage lost every mark queued in it (audit F-32).
ALTER TABLE analytics_processing_events ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX analytics_processing_events_due_idx ON analytics_processing_events (next_attempt_at) WHERE status = 'pending';

-- Marks set aside only because the analytics didn't know their kind of event (audit F-10) are worked out now.
UPDATE analytics_processing_events SET status = 'pending', attempts = 0, last_error = ''
WHERE event_type = 'assignment_graded' AND status = 'quarantined';

-- +goose Down
DROP INDEX analytics_processing_events_due_idx;
ALTER TABLE analytics_processing_events DROP COLUMN next_attempt_at;
