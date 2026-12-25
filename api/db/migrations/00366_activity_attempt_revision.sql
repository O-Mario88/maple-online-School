-- +goose Up
-- A learner's draft of an activity counts its changes (docs/learning-framework.md, section 3). A device sends the
-- revision it last read when it saves; a save that names an older one is refused, so a second device can never
-- replace newer work without being told. Work in hand starts at 0 and a client that sends no revision saves as before.
ALTER TABLE activity_attempts ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0);

-- +goose Down
ALTER TABLE activity_attempts DROP COLUMN revision;
