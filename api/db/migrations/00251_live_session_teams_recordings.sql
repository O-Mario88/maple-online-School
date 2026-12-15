-- +goose Up
-- Live classes on Microsoft Teams (docs/live-classes-teams.md, TM4): when Maple last saved the meeting's recordings as
-- the lesson's recorded lessons, so each class's recordings are fetched once.
ALTER TABLE live_sessions_livesession ADD COLUMN recording_synced_at timestamptz;

-- +goose Down
ALTER TABLE live_sessions_livesession DROP COLUMN recording_synced_at;
