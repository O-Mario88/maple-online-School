-- +goose Up
-- My applications (Edwin's School Connect mockup 11): when the school asks for a correction it may say by when, and a
-- sitting's requirements say when its papers start, so the learner sees the dates that matter in one place.
ALTER TABLE exam_registration_applications ADD COLUMN correction_due_at timestamptz;
ALTER TABLE exam_registration_applications ADD CONSTRAINT exam_registration_applications_correction_due
    CHECK (correction_due_at IS NULL OR status IN ('info_required', 'returned'));
ALTER TABLE national_exam_requirements ADD COLUMN exams_start_on date;

-- +goose Down
ALTER TABLE national_exam_requirements DROP COLUMN exams_start_on;
ALTER TABLE exam_registration_applications DROP CONSTRAINT exam_registration_applications_correction_due;
ALTER TABLE exam_registration_applications DROP COLUMN correction_due_at;
