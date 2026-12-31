-- +goose Up
-- Once a live class ends, who opened its room and who didn't becomes the attendance the rest of Maple reads. Joining used
-- to be kept on the register alone, so a learner who came counted as attending nowhere else (audit F-15). worked_out
-- tells such a row from a mark a teacher (or Teams for them) made, and attendance_kept_at says the class is done.
ALTER TABLE lessons_lessonattendance ADD COLUMN worked_out boolean NOT NULL DEFAULT false;
ALTER TABLE live_sessions_livesession ADD COLUMN attendance_kept_at timestamptz;
CREATE INDEX live_sessions_livesession_attendance_due_idx ON live_sessions_livesession (id) WHERE attendance_kept_at IS NULL;

-- A learner the teacher excused was written down as absent, which counted against them.
UPDATE lessons_lessonattendance a SET status = 'excused'
FROM live_class_register r JOIN live_sessions_livesession s ON s.id = r.session_id
WHERE a.lesson_id = s.lesson_id AND a.student_id = r.student_id AND r.status = 'excused' AND a.status = 'absent';

-- +goose Down
UPDATE lessons_lessonattendance SET status = 'absent' WHERE status = 'excused';
DELETE FROM lessons_lessonattendance WHERE worked_out;
DROP INDEX live_sessions_livesession_attendance_due_idx;
ALTER TABLE live_sessions_livesession DROP COLUMN attendance_kept_at;
ALTER TABLE lessons_lessonattendance DROP COLUMN worked_out;
