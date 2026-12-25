-- +goose Up
-- A parent asks for a meeting and the teacher answers in their conversation, so a new meeting is Requested, not
-- Confirmed (audit finding F-015).
ALTER TABLE parent_teacher_meetings DROP CONSTRAINT IF EXISTS parent_teacher_meetings_status_check;
ALTER TABLE parent_teacher_meetings ADD CONSTRAINT parent_teacher_meetings_status_check
    CHECK (status IN ('Requested', 'Confirmed', 'Rescheduled', 'Cancelled'));
ALTER TABLE parent_teacher_meetings ALTER COLUMN status SET DEFAULT 'Requested';

-- +goose Down
UPDATE parent_teacher_meetings SET status = 'Confirmed' WHERE status = 'Requested';
ALTER TABLE parent_teacher_meetings ALTER COLUMN status SET DEFAULT 'Confirmed';
ALTER TABLE parent_teacher_meetings DROP CONSTRAINT IF EXISTS parent_teacher_meetings_status_check;
ALTER TABLE parent_teacher_meetings ADD CONSTRAINT parent_teacher_meetings_status_check
    CHECK (status IN ('Confirmed', 'Rescheduled', 'Cancelled'));
