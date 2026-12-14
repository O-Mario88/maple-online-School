-- +goose Up
-- School admin › Timetable (docs/school-timetable.md): a period can be something other than a curriculum subject,
-- such as Guidance or Library, or show a subject under the school's own name for it (Art & Craft). The label is that
-- name; a lesson or a class's periods per week has a subject, a label, or both.
ALTER TABLE scheduling_timetableslot ADD COLUMN label text NOT NULL DEFAULT '' CHECK (length(label) <= 40);

ALTER TABLE school_timetable_requirements DROP CONSTRAINT school_timetable_requirements_pkey;
ALTER TABLE school_timetable_requirements ALTER COLUMN subject_id DROP NOT NULL;
ALTER TABLE school_timetable_requirements ADD COLUMN label text NOT NULL DEFAULT '' CHECK (length(label) <= 40);
ALTER TABLE school_timetable_requirements ADD CHECK (subject_id IS NOT NULL OR label <> '');
CREATE UNIQUE INDEX school_timetable_requirements_key ON school_timetable_requirements (class_id, coalesce(subject_id, 0), label);

-- +goose Down
DROP INDEX school_timetable_requirements_key;
ALTER TABLE school_timetable_requirements DROP COLUMN label;
ALTER TABLE scheduling_timetableslot DROP COLUMN label;
