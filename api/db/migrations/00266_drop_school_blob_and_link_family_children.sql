-- +goose Up
-- Remove School Admin JSON-blob workspace table (restored to real-record routes)
-- and link Parent Approvals & Attendance directly to real accounts_user children
-- verified through parent_portal_parentstudentlink.

DROP TABLE IF EXISTS school_admin_workspace_modules;

ALTER TABLE family_booking_approvals
    ADD COLUMN IF NOT EXISTS child_user_id BIGINT REFERENCES accounts_user(id) ON DELETE CASCADE;
DELETE FROM family_booking_approvals WHERE child_user_id IS NULL;
ALTER TABLE family_booking_approvals
    ALTER COLUMN child_user_id SET NOT NULL;
ALTER TABLE family_booking_approvals
    DROP COLUMN IF EXISTS child_name;
CREATE INDEX IF NOT EXISTS idx_family_booking_approvals_parent_child
    ON family_booking_approvals (parent_user_id, child_user_id);

ALTER TABLE family_attendance_records
    ADD COLUMN IF NOT EXISTS child_user_id BIGINT REFERENCES accounts_user(id) ON DELETE CASCADE;
DELETE FROM family_attendance_records WHERE child_user_id IS NULL;
ALTER TABLE family_attendance_records
    ALTER COLUMN child_user_id SET NOT NULL;
ALTER TABLE family_attendance_records
    DROP CONSTRAINT IF EXISTS family_attendance_records_parent_user_id_child_key_day_labe_key;
ALTER TABLE family_attendance_records
    DROP COLUMN IF EXISTS child_key,
    DROP COLUMN IF EXISTS child_name;
ALTER TABLE family_attendance_records
    DROP CONSTRAINT IF EXISTS family_attendance_records_parent_child_day_key;
ALTER TABLE family_attendance_records
    ADD CONSTRAINT family_attendance_records_parent_child_day_key
    UNIQUE (parent_user_id, child_user_id, day_label);
CREATE INDEX IF NOT EXISTS idx_family_attendance_records_parent_child
    ON family_attendance_records (parent_user_id, child_user_id);

ALTER TABLE family_absence_excuses
    ADD COLUMN IF NOT EXISTS child_user_id BIGINT REFERENCES accounts_user(id) ON DELETE CASCADE;
DELETE FROM family_absence_excuses WHERE child_user_id IS NULL;
ALTER TABLE family_absence_excuses
    ALTER COLUMN child_user_id SET NOT NULL;
ALTER TABLE family_absence_excuses
    DROP COLUMN IF EXISTS child_key,
    DROP COLUMN IF EXISTS child_name;
CREATE INDEX IF NOT EXISTS idx_family_absence_excuses_parent_child
    ON family_absence_excuses (parent_user_id, child_user_id);

-- +goose Down
ALTER TABLE family_absence_excuses
    ADD COLUMN IF NOT EXISTS child_key TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS child_name TEXT NOT NULL DEFAULT '';
ALTER TABLE family_absence_excuses
    DROP COLUMN IF EXISTS child_user_id;

ALTER TABLE family_attendance_records
    DROP CONSTRAINT IF EXISTS family_attendance_records_parent_child_day_key;
ALTER TABLE family_attendance_records
    ADD COLUMN IF NOT EXISTS child_key TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS child_name TEXT NOT NULL DEFAULT '';
ALTER TABLE family_attendance_records
    DROP COLUMN IF EXISTS child_user_id;
ALTER TABLE family_attendance_records
    ADD CONSTRAINT family_attendance_records_parent_user_id_child_key_day_labe_key
    UNIQUE (parent_user_id, child_key, day_label);

ALTER TABLE family_booking_approvals
    ADD COLUMN IF NOT EXISTS child_name TEXT NOT NULL DEFAULT '';
ALTER TABLE family_booking_approvals
    DROP COLUMN IF EXISTS child_user_id;
