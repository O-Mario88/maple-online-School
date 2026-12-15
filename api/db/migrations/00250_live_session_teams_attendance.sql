-- +goose Up
-- Live classes on Microsoft Teams (docs/live-classes-teams.md, TM3): when Maple last filled the lesson's register from
-- the meeting's Teams attendance report, so each class's report is read once.
ALTER TABLE live_sessions_livesession ADD COLUMN attendance_synced_at timestamptz;

-- +goose Down
ALTER TABLE live_sessions_livesession DROP COLUMN attendance_synced_at;
