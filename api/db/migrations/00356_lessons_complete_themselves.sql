-- +goose Up
-- A live lesson is complete once a recording of 30 minutes or more is among its recorded lessons (Edwin, 21 Dec 2026):
-- no teacher marks it so. measured is whether Maple took the recording's length from the recording itself, as it does
-- from Microsoft Teams; a length somebody typed doesn't complete a lesson. ended_at is when the teacher ended the
-- class, which closes its room and says nothing about whether it is complete.
ALTER TABLE lessons_lessonrecording ADD COLUMN measured boolean NOT NULL DEFAULT false;
UPDATE lessons_lessonrecording SET measured = true WHERE url LIKE '/api/v1/live-sessions/recordings/%';
ALTER TABLE live_sessions_livesession ADD COLUMN ended_at timestamptz;

-- +goose Down
ALTER TABLE live_sessions_livesession DROP COLUMN ended_at;
ALTER TABLE lessons_lessonrecording DROP COLUMN measured;
